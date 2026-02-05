import { useState, useMemo, forwardRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { FileText, Download, Calendar, Loader2, Eye } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { generateMonthlyPDF, generateAnnualPDF } from '@/lib/pdfGenerator';
import { useDataCache } from '@/hooks/useDataCache';
import { useSettings } from '@/contexts/SettingsContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getSystemYear, getSystemMonth } from '@/lib/dateUtils';

interface ReportData {
  totalMonthlyIncome: number;
  totalExtraordinaryIncome: number;
  totalExpenses: number;
  balance: number;
  paymentsCount: number;
  pendingCount: number;
  expensesByCategory: Record<string, number>;
  memberPayments: Array<{
    memberName: string;
    totalPaid: number;
    paymentCount: number;
  }>;
  debtors: Array<{
    memberName: string;
    pendingMonths: number;
  }>;
  extraordinaryDetails?: Array<{
    name: string;
    collected: number;
    expected: number;
  }>;
  expensesDetail?: Array<{
    description: string;
    category: string;
    amount: number;
    date: string;
  }>;
}

interface MonthlyBreakdown {
  month: string;
  monthlyIncome: number;
  extraordinaryIncome: number;
  expenses: number;
  balance: number;
}

const MONTHS = [
  { value: '1', label: 'Enero' },
  { value: '2', label: 'Febrero' },
  { value: '3', label: 'Marzo' },
  { value: '4', label: 'Abril' },
  { value: '5', label: 'Mayo' },
  { value: '6', label: 'Junio' },
  { value: '7', label: 'Julio' },
  { value: '8', label: 'Agosto' },
  { value: '9', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const Reports = forwardRef<HTMLDivElement>(function Reports(_props, ref) {
  const [generatingMonthly, setGeneratingMonthly] = useState(false);
  const [generatingAnnual, setGeneratingAnnual] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(getSystemMonth().toString());
  const [selectedYear, setSelectedYear] = useState(getSystemYear().toString());
  const [previewData, setPreviewData] = useState<{ type: 'monthly' | 'annual'; data: ReportData; monthlyBreakdown?: MonthlyBreakdown[] } | null>(null);
  const { toast } = useToast();

  // Use reactive settings from context
  const { settings } = useSettings();

  // Use cached data - data is pre-loaded so should be instant
  const { 
    activeMembers, 
    monthlyPayments, 
    expenses, 
    extraordinaryIncomes, 
    extraordinaryPayments,
    loading,
    summary
  } = useDataCache();

  const currentYear = getSystemYear();
  const years = Array.from({ length: 5 }, (_, i) => (currentYear - i).toString());

  // Use reactive settings values
  const institutionName = settings.institution_name;
  const monthlyReportTemplate = settings.monthly_report_template;
  const annualReportTemplate = settings.annual_report_template;

  // Calculate monthly report data from cached data
  // CRITICAL FIX: Filter by paid_at date, NOT by month/year columns
  const calculateMonthlyData = useMemo(() => {
    return (month: number, year: number): ReportData => {
      // Date range for the selected month
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      
      // CRITICAL: Filter payments by paid_at date (when payment was made), NOT by month/year columns
      // This ensures payments are grouped by ACTUAL payment date
      // All payments in monthly_payments are paid (existence = paid)
      const paidPaymentsInPeriod = monthlyPayments.filter(p => {
        if (!p.paid_at) return false;
        // Extract date from paid_at timestamp
        const paidDate = p.paid_at.split('T')[0];
        return paidDate >= startDate && paidDate <= endDate;
      });
      
      // Calculate total monthly income from REAL paid payments in this period
      const totalMonthlyIncome = paidPaymentsInPeriod.reduce((sum, p) => sum + Number(p.amount || 0), 0);

      // Get unique members who paid IN this month (by paid_at date)
      const paidMemberIds = new Set(paidPaymentsInPeriod.map(p => p.member_id));
      const membersWhoPaid = paidMemberIds.size;
      const membersWhoDidNotPay = activeMembers.length - membersWhoPaid;

      // Filter expenses for selected month/year
      const monthExpenses = expenses.filter(e => e.expense_date >= startDate && e.expense_date <= endDate);
      const totalExpenses = monthExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

      // Filter extraordinary payments for this month (by payment_date)
      const monthExtraPayments = extraordinaryPayments.filter(p => {
        if (!p.payment_date) return false;
        return p.payment_date >= startDate && p.payment_date <= endDate;
      });
      const totalExtraordinaryIncome = monthExtraPayments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);

      // Expenses by category
      const expensesByCategory: Record<string, number> = {};
      monthExpenses.forEach(e => {
        const cat = e.category || 'otros';
        expensesByCategory[cat] = (expensesByCategory[cat] || 0) + Number(e.amount || 0);
      });

      // Build extraordinary details for incomes with payments this month
      const extraordinaryDetails = extraordinaryIncomes.map(income => {
        const incomePayments = monthExtraPayments.filter(p => p.extraordinary_fee_id === income.id);
        const collected = incomePayments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
        // Only include if there were payments this month
        if (collected === 0) return null;
        return {
          name: income.name,
          expected: Number(income.amount_per_member) * activeMembers.length,
          collected,
        };
      }).filter((item): item is { name: string; expected: number; collected: number } => item !== null);

      // Add any remaining extraordinary incomes created this month but with no payments
      const monthStart = new Date(year, month - 1, 1);
      const monthEnd = new Date(year, month, 0, 23, 59, 59);
      
      const newIncomes = extraordinaryIncomes.filter(i => {
        const createdAt = new Date(i.created_at);
        if (createdAt < monthStart || createdAt > monthEnd) return false;
        // Only add if not already in the list
        return !extraordinaryDetails.some(d => d.name === i.name);
      });
      
      newIncomes.forEach(income => {
        extraordinaryDetails.push({
          name: income.name,
          expected: Number(income.amount_per_member) * activeMembers.length,
          collected: 0,
        });
      });

      // Expenses detail
      const expensesDetail = monthExpenses.map(e => ({
        description: e.description,
        category: e.category || 'otros',
        amount: Number(e.amount || 0),
        date: e.expense_date,
      }));

      // Member payments for the month - show members who paid in this period
      const memberPaymentsList = activeMembers.map(member => {
        const memberPaidPayments = paidPaymentsInPeriod.filter(p => p.member_id === member.id);
        return {
          memberName: member.full_name,
          totalPaid: memberPaidPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
          paymentCount: memberPaidPayments.length,
        };
      });

      // Debtors (members without payment this month)
      const debtors = activeMembers
        .filter(m => !paidMemberIds.has(m.id))
        .map(m => ({
          memberName: m.full_name,
          pendingMonths: 1,
        }));

      return {
        totalMonthlyIncome,
        totalExtraordinaryIncome,
        totalExpenses,
        balance: totalMonthlyIncome + totalExtraordinaryIncome - totalExpenses,
        paymentsCount: membersWhoPaid, // Number of unique members who paid (by paid_at)
        pendingCount: membersWhoDidNotPay, // Number of members who didn't pay
        expensesByCategory,
        memberPayments: memberPaymentsList,
        debtors,
        extraordinaryDetails,
        expensesDetail,
      };
    };
  }, [monthlyPayments, expenses, extraordinaryIncomes, extraordinaryPayments, activeMembers]);

  // Calculate annual report data
  // CRITICAL FIX: Filter by paid_at date, NOT by year column
  const calculateAnnualData = useMemo(() => {
    return (year: number): { reportData: ReportData; monthlyBreakdown: MonthlyBreakdown[] } => {
      // Date range for the year
      const startDate = `${year}-01-01`;
      const endDate = `${year}-12-31`;
      
      // CRITICAL: Filter payments by paid_at date, NOT by year column
      // All payments in monthly_payments are paid (existence = paid)
      const paidPaymentsInYear = monthlyPayments.filter(p => {
        if (!p.paid_at) return false;
        const paidDate = p.paid_at.split('T')[0];
        return paidDate >= startDate && paidDate <= endDate;
      });
      
      const totalMonthlyIncome = paidPaymentsInYear.reduce((sum, p) => sum + Number(p.amount || 0), 0);

      // Get unique members who paid this year
      const paidMemberIds = new Set(paidPaymentsInYear.map(p => p.member_id));
      const totalMembersWhoPaid = paidMemberIds.size;

      // Get all expenses for the year
      const yearExpenses = expenses.filter(e => e.expense_date >= startDate && e.expense_date <= endDate);
      const totalExpenses = yearExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

      // Get all extraordinary payments for the year
      const yearExtraPayments = extraordinaryPayments.filter(p => {
        if (!p.payment_date) return false;
        return p.payment_date >= startDate && p.payment_date <= endDate;
      });
      const totalExtraordinaryIncome = yearExtraPayments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);

      // Expenses by category
      const expensesByCategory: Record<string, number> = {};
      yearExpenses.forEach(e => {
        const cat = e.category || 'otros';
        expensesByCategory[cat] = (expensesByCategory[cat] || 0) + Number(e.amount || 0);
      });

      // Build extraordinary details for incomes with payments this year
      const extraordinaryDetails = extraordinaryIncomes.map(income => {
        const incomePayments = yearExtraPayments.filter(p => p.extraordinary_fee_id === income.id);
        const collected = incomePayments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
        if (collected === 0) {
          // Check if income was created this year
          const createdAt = new Date(income.created_at);
          if (createdAt.getFullYear() !== year) return null;
        }
        return {
          name: income.name,
          expected: Number(income.amount_per_member) * activeMembers.length,
          collected,
        };
      }).filter((item): item is { name: string; expected: number; collected: number } => item !== null);

      // Member payments for the year
      const memberPaymentsList = activeMembers.map(member => {
        const memberPaidPayments = paidPaymentsInYear.filter(p => p.member_id === member.id);
        // Count unique months paid (by looking at paid_at month)
        const uniqueMonthsPaid = new Set(
          memberPaidPayments.map(p => {
            const paidDate = new Date(p.paid_at!);
            return `${paidDate.getMonth() + 1}-${paidDate.getFullYear()}`;
          })
        ).size;
        return {
          memberName: member.full_name,
          totalPaid: memberPaidPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
          paymentCount: uniqueMonthsPaid,
        };
      });

      // Debtors - members who haven't paid anything this year
      const debtors = activeMembers
        .filter(m => !paidMemberIds.has(m.id))
        .map(m => ({
          memberName: m.full_name,
          pendingMonths: 12, // Full year if no payments
        }));

      // Monthly breakdown - group by paid_at month
      const monthlyBreakdown: MonthlyBreakdown[] = [];
      for (let month = 1; month <= 12; month++) {
        const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
        const lastDay = new Date(year, month, 0).getDate();
        const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        
        // Filter by paid_at date
        const monthPaidPayments = paidPaymentsInYear.filter(p => {
          const paidDate = p.paid_at!.split('T')[0];
          return paidDate >= monthStart && paidDate <= monthEnd;
        });
        const monthlyIncome = monthPaidPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

        const monthExpensesList = yearExpenses.filter(e => e.expense_date >= monthStart && e.expense_date <= monthEnd);
        const monthExpenseTotal = monthExpensesList.reduce((sum, e) => sum + Number(e.amount || 0), 0);

        const monthExtraPaymentsList = yearExtraPayments.filter(
          p => p.payment_date && p.payment_date >= monthStart && p.payment_date <= monthEnd
        );
        const extraordinaryTotal = monthExtraPaymentsList.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);

        monthlyBreakdown.push({
          month: MONTH_NAMES[month - 1],
          monthlyIncome,
          extraordinaryIncome: extraordinaryTotal,
          expenses: monthExpenseTotal,
          balance: monthlyIncome + extraordinaryTotal - monthExpenseTotal,
        });
      }

      return {
        reportData: {
          totalMonthlyIncome,
          totalExtraordinaryIncome,
          totalExpenses,
          balance: totalMonthlyIncome + totalExtraordinaryIncome - totalExpenses,
          paymentsCount: totalMembersWhoPaid,
          pendingCount: debtors.length,
          expensesByCategory,
          memberPayments: memberPaymentsList,
          debtors,
          extraordinaryDetails,
        },
        monthlyBreakdown,
      };
    };
  }, [monthlyPayments, expenses, extraordinaryIncomes, extraordinaryPayments, activeMembers]);

  const handlePreviewMonthly = () => {
    const month = parseInt(selectedMonth);
    const year = parseInt(selectedYear);
    const data = calculateMonthlyData(month, year);
    setPreviewData({ type: 'monthly', data });
  };

  const handlePreviewAnnual = () => {
    const year = parseInt(selectedYear);
    const { reportData, monthlyBreakdown } = calculateAnnualData(year);
    setPreviewData({ type: 'annual', data: reportData, monthlyBreakdown });
  };

  const generateMonthlyReport = async () => {
    setGeneratingMonthly(true);
    try {
      const month = parseInt(selectedMonth);
      const year = parseInt(selectedYear);

      const reportData = calculateMonthlyData(month, year);
      
      const pdf = await generateMonthlyPDF(
        reportData,
        month,
        year,
        institutionName,
        monthlyReportTemplate
      );

      const monthName = MONTHS.find(m => m.value === selectedMonth)?.label || '';
      pdf.save(`Informe_Mensual_${monthName}_${year}.pdf`);

      toast({
        title: 'Informe Generado',
        description: `Informe de ${monthName} ${year} descargado correctamente`,
      });
    } catch (error) {
      console.error('Error generating monthly report:', error);
      toast({
        title: 'Error',
        description: 'No se pudo generar el informe mensual',
        variant: 'destructive',
      });
    } finally {
      setGeneratingMonthly(false);
    }
  };

  const generateAnnualReport = async () => {
    setGeneratingAnnual(true);
    try {
      const year = parseInt(selectedYear);
      const { reportData, monthlyBreakdown } = calculateAnnualData(year);

      const pdf = await generateAnnualPDF(
        reportData,
        year,
        institutionName,
        annualReportTemplate,
        monthlyBreakdown
      );

      pdf.save(`Informe_Anual_${year}.pdf`);

      toast({
        title: 'Informe Generado',
        description: `Informe anual ${year} descargado correctamente`,
      });
    } catch (error) {
      console.error('Error generating annual report:', error);
      toast({
        title: 'Error',
        description: 'No se pudo generar el informe anual',
        variant: 'destructive',
      });
    } finally {
      setGeneratingAnnual(false);
    }
  };

  // Show minimal loading only on initial load (no cached data)
  if (loading && !summary) {
    return (
      <div ref={ref} className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Get current preview data for the selected month/year
  const currentMonthData = calculateMonthlyData(parseInt(selectedMonth), parseInt(selectedYear));
  const currentAnnualResult = calculateAnnualData(parseInt(selectedYear));

  return (
    <div ref={ref} className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Informes</h1>
        <p className="text-muted-foreground mt-1">
          Generación de informes financieros oficiales en formato PDF
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Monthly Report Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Informe Mensual
            </CardTitle>
            <CardDescription>
              Documento oficial con datos reales del mes seleccionado
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Mes</Label>
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTHS.map(month => (
                      <SelectItem key={month.value} value={month.value}>
                        {month.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Año</Label>
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {years.map(year => (
                      <SelectItem key={year} value={year}>
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Real-time data preview */}
            <div className="rounded-lg border p-3 bg-muted/50 space-y-2">
              <h4 className="font-semibold text-sm">Datos del período:</h4>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cuotas mensuales:</span>
                  <span className="font-medium">${currentMonthData.totalMonthlyIncome.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Extraordinarios:</span>
                  <span className="font-medium">${currentMonthData.totalExtraordinaryIncome.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gastos:</span>
                  <span className="font-medium">${currentMonthData.totalExpenses.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Balance:</span>
                  <span className={`font-bold ${currentMonthData.balance >= 0 ? 'text-success' : 'text-destructive'}`}>
                    ${currentMonthData.balance.toFixed(2)}
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground pt-1 border-t">
                {currentMonthData.paymentsCount} pagos registrados • {currentMonthData.pendingCount} pendientes
              </div>
            </div>

            <div className="flex gap-2">
              <Button 
                variant="outline"
                className="flex-1" 
                onClick={handlePreviewMonthly}
              >
                <Eye className="mr-2 h-4 w-4" />
                Vista Previa
              </Button>
              <Button 
                className="flex-1" 
                onClick={generateMonthlyReport}
                disabled={generatingMonthly}
              >
                {generatingMonthly ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" />
                    Descargar PDF
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Annual Report Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Informe Anual
            </CardTitle>
            <CardDescription>
              Consolidado anual con detalle mensual comparativo
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Año</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map(year => (
                    <SelectItem key={year} value={year}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Real-time data preview */}
            <div className="rounded-lg border p-3 bg-muted/50 space-y-2">
              <h4 className="font-semibold text-sm">Consolidado anual:</h4>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cuotas mensuales:</span>
                  <span className="font-medium">${currentAnnualResult.reportData.totalMonthlyIncome.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Extraordinarios:</span>
                  <span className="font-medium">${currentAnnualResult.reportData.totalExtraordinaryIncome.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gastos totales:</span>
                  <span className="font-medium">${currentAnnualResult.reportData.totalExpenses.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Balance anual:</span>
                  <span className={`font-bold ${currentAnnualResult.reportData.balance >= 0 ? 'text-success' : 'text-destructive'}`}>
                    ${currentAnnualResult.reportData.balance.toFixed(2)}
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground pt-1 border-t">
                {currentAnnualResult.reportData.paymentsCount} pagos totales • {currentAnnualResult.reportData.pendingCount} miembros con deuda
              </div>
            </div>

            <div className="flex gap-2">
              <Button 
                variant="outline"
                className="flex-1" 
                onClick={handlePreviewAnnual}
              >
                <Eye className="mr-2 h-4 w-4" />
                Vista Previa
              </Button>
              <Button 
                className="flex-1" 
                onClick={generateAnnualReport}
                disabled={generatingAnnual}
              >
                {generatingAnnual ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" />
                    Descargar PDF
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Preview Dialog */}
      <Dialog open={!!previewData} onOpenChange={() => setPreviewData(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              Vista Previa - {previewData?.type === 'monthly' 
                ? `Informe Mensual ${MONTHS.find(m => m.value === selectedMonth)?.label} ${selectedYear}`
                : `Informe Anual ${selectedYear}`
              }
            </DialogTitle>
          </DialogHeader>
          
          {previewData && (
            <div className="space-y-6">
              {/* Institution Header */}
              <div className="text-center border-b pb-4">
                <h2 className="text-xl font-bold">{institutionName}</h2>
                <p className="text-muted-foreground">
                  {previewData.type === 'monthly' ? 'INFORME MENSUAL DE TESORERÍA' : 'INFORME ANUAL DE TESORERÍA'}
                </p>
              </div>

              {/* Template text */}
              <div className="text-sm text-muted-foreground italic bg-muted/30 p-3 rounded-lg">
                {previewData.type === 'monthly' ? monthlyReportTemplate : annualReportTemplate}
              </div>

              {/* Financial Summary */}
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Ingresos</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Cuotas mensuales:</span>
                      <span className="font-medium">${previewData.data.totalMonthlyIncome.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Cuotas extraordinarias:</span>
                      <span className="font-medium">${previewData.data.totalExtraordinaryIncome.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-t pt-2 font-bold">
                      <span>Total ingresos:</span>
                      <span>${(previewData.data.totalMonthlyIncome + previewData.data.totalExtraordinaryIncome).toFixed(2)}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Egresos y Balance</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Total gastos:</span>
                      <span className="font-medium">${previewData.data.totalExpenses.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-t pt-2 font-bold">
                      <span>Balance:</span>
                      <span className={previewData.data.balance >= 0 ? 'text-success' : 'text-destructive'}>
                        ${previewData.data.balance.toFixed(2)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Monthly Breakdown for Annual Reports */}
              {previewData.monthlyBreakdown && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Detalle Mensual</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b">
                            <th className="text-left py-2">Mes</th>
                            <th className="text-right py-2">Cuotas</th>
                            <th className="text-right py-2">Extraordinarios</th>
                            <th className="text-right py-2">Gastos</th>
                            <th className="text-right py-2">Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewData.monthlyBreakdown.map((m, i) => (
                            <tr key={i} className="border-b">
                              <td className="py-2">{m.month}</td>
                              <td className="text-right py-2">${m.monthlyIncome.toFixed(2)}</td>
                              <td className="text-right py-2">${m.extraordinaryIncome.toFixed(2)}</td>
                              <td className="text-right py-2">${m.expenses.toFixed(2)}</td>
                              <td className={`text-right py-2 font-medium ${m.balance >= 0 ? 'text-success' : 'text-destructive'}`}>
                                ${m.balance.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Expenses by Category */}
              {Object.keys(previewData.data.expensesByCategory).length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Gastos por Categoría</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-1 text-sm">
                      {Object.entries(previewData.data.expensesByCategory).map(([cat, amount]) => (
                        <div key={cat} className="flex justify-between">
                          <span className="capitalize">{cat}</span>
                          <span>${amount.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button variant="outline" onClick={() => setPreviewData(null)}>
                  Cerrar
                </Button>
                <Button onClick={() => {
                  setPreviewData(null);
                  if (previewData.type === 'monthly') {
                    generateMonthlyReport();
                  } else {
                    generateAnnualReport();
                  }
                }}>
                  <Download className="mr-2 h-4 w-4" />
                  Descargar PDF
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
});

export default Reports;
