import { useState, useEffect, forwardRef, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { FileText, Settings2, Download, Loader2, MessageCircle, Eye } from 'lucide-react';
import { generateCollectionLetterPDF } from '@/lib/pdfGenerator';
import { useDataCache } from '@/hooks/useDataCache';
import { useDebtCalculation } from '@/hooks/useDebtCalculation';
import { useSettings } from '@/contexts/SettingsContext';
import { getFormattedSystemDate } from '@/lib/dateUtils';
import { openWhatsApp, generateDebtReminderMessage } from '@/lib/whatsappUtils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const Settings = forwardRef<HTMLDivElement>(function Settings(_props, ref) {
  const { toast } = useToast();
  const { settings, updateSettings, loading: settingsLoading } = useSettings();
  
  // Local state for form inputs
  const [monthlyFee, setMonthlyFee] = useState(settings.monthly_fee_base.toString());
  const [institutionName, setInstitutionName] = useState(settings.institution_name);
  const [monthlyReportTemplate, setMonthlyReportTemplate] = useState(settings.monthly_report_template);
  const [annualReportTemplate, setAnnualReportTemplate] = useState(settings.annual_report_template);
  const [saving, setSaving] = useState(false);

  // Sync local state when settings change from context
  useEffect(() => {
    setMonthlyFee(settings.monthly_fee_base.toString());
    setInstitutionName(settings.institution_name);
    setMonthlyReportTemplate(settings.monthly_report_template || '');
    setAnnualReportTemplate(settings.annual_report_template || '');
  }, [settings]);

  // Use cached data for members and treasurer
  const { activeMembers, treasurer, loading: cacheLoading } = useDataCache();

  // Collection letter state
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [generatingLetter, setGeneratingLetter] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  // Use debt calculation hook - calculation is now synchronous, no loading
  const { debtInfo } = useDebtCalculation(selectedMemberId || null);
  
  // Cleanup PDF preview URL when unmounting
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  const handleSaveFinancial = async () => {
    setSaving(true);
    try {
      await updateSettings({
        monthly_fee_base: parseFloat(monthlyFee),
        institution_name: institutionName,
      });
      
      toast({
        title: 'Configuración guardada',
        description: 'Los parámetros han sido actualizados y aplicados en toda la app',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'No se pudieron guardar los parámetros',
        variant: 'destructive',
      });
    }
    setSaving(false);
  };

  const handleSaveReportTemplates = async () => {
    setSaving(true);
    try {
      await updateSettings({
        monthly_report_template: monthlyReportTemplate,
        annual_report_template: annualReportTemplate,
      });
      
      toast({
        title: 'Plantillas guardadas',
        description: 'Las plantillas de informes han sido actualizadas',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'No se pudieron guardar las plantillas',
        variant: 'destructive',
      });
    }
    setSaving(false);
  };

  // Generate PDF for both preview and download
  const generatePDF = useCallback(async () => {
    if (!selectedMemberId || !debtInfo) return null;

    const selectedMember = activeMembers.find(m => m.id === selectedMemberId);
    if (!selectedMember) return null;

    if (!treasurer) {
      toast({
        title: 'Error',
        description: 'No hay un tesorero configurado. Por favor, asigne un tesorero en el módulo de Miembros.',
        variant: 'destructive',
      });
      return null;
    }

    if (debtInfo.monthsOverdue === 0) {
      toast({
        title: 'Sin deuda',
        description: 'Este miembro no tiene cuotas pendientes.',
        variant: 'default',
      });
      return null;
    }

    // Use centralized system date
    const currentDate = getFormattedSystemDate();

    const pdf = await generateCollectionLetterPDF({
      memberName: selectedMember.full_name,
      memberDegree: selectedMember.degree || '',
      institutionName: settings.institution_name,
      monthsOverdue: debtInfo.monthsOverdue,
      totalOwed: debtInfo.totalOwed,
      pendingMonths: debtInfo.pendingMonths,
      treasurerName: treasurer.full_name,
      treasurerDegree: treasurer.degree || '',
      currentDate,
    });

    return { pdf, memberName: selectedMember.full_name };
  }, [selectedMemberId, debtInfo, activeMembers, treasurer, settings.institution_name, toast]);

  // Preview PDF
  const handlePreviewPDF = async () => {
    setGeneratingLetter(true);
    try {
      const result = await generatePDF();
      if (result) {
        // Cleanup previous URL if exists
        if (pdfPreviewUrl) {
          URL.revokeObjectURL(pdfPreviewUrl);
        }
        
        // Create blob URL for preview
        const blob = result.pdf.output('blob');
        const url = URL.createObjectURL(blob);
        setPdfPreviewUrl(url);
        setShowPdfPreview(true);
      }
    } catch (error) {
      console.error('Error generating PDF preview:', error);
      toast({
        title: 'Error',
        description: 'No se pudo generar la vista previa del PDF',
        variant: 'destructive',
      });
    } finally {
      setGeneratingLetter(false);
    }
  };

  // Download PDF
  const handleDownloadPDF = async () => {
    setGeneratingLetter(true);
    try {
      const result = await generatePDF();
      if (result) {
        result.pdf.save(`Comunicado_Cobro_${result.memberName.replace(/\s+/g, '_')}.pdf`);
        
        toast({
          title: 'Comunicado generado',
          description: 'El PDF ha sido descargado correctamente',
        });
      }
    } catch (error) {
      console.error('Error generating collection letter:', error);
      toast({
        title: 'Error',
        description: 'No se pudo generar el comunicado',
        variant: 'destructive',
      });
    } finally {
      setGeneratingLetter(false);
    }
  };

  // Show minimal loading only on first load
  if (settingsLoading && cacheLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const selectedMember = selectedMemberId ? activeMembers.find(m => m.id === selectedMemberId) : null;

  return (
    <div ref={ref} className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Configuración</h1>
        <p className="text-muted-foreground mt-1">
          Personalización y gestión de parámetros del sistema
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5" />
              Parámetros Generales
            </CardTitle>
            <CardDescription>
              Configuración institucional y financiera
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="institution-name">Nombre de la Institución</Label>
              <Input
                id="institution-name"
                value={institutionName}
                onChange={e => setInstitutionName(e.target.value)}
                placeholder="Nombre de la logia"
              />
              <p className="text-xs text-muted-foreground">
                Aparece en la barra lateral y en todos los documentos PDF
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="monthly-fee">Cuota Mensual Base ($)</Label>
              <Input
                id="monthly-fee"
                type="number"
                step="0.01"
                min="0"
                value={monthlyFee}
                onChange={e => setMonthlyFee(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Valor por defecto de la cuota mensual en Tesorería y para nuevos miembros
              </p>
            </div>

            <Button onClick={handleSaveFinancial} className="w-full" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar Parámetros'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Comunicado por Mora (PDF)
            </CardTitle>
            <CardDescription>
              Genera carta de cobro formal para miembros con pagos atrasados
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Seleccionar Miembro</Label>
              <Select value={selectedMemberId} onValueChange={setSelectedMemberId}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione un miembro" />
                </SelectTrigger>
                <SelectContent>
                  {activeMembers.map(member => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {debtInfo && selectedMember && (
              <div className="rounded-lg border p-4 space-y-3 bg-muted/50">
                {/* Miembro */}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Miembro:</span>
                  <span className="font-bold">{selectedMember.full_name}</span>
                </div>

                {/* Año fiscal */}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Año fiscal:</span>
                  <span className="font-medium">{debtInfo.fiscalYearLabel}</span>
                </div>
                
                {/* Cuota mensual individual */}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Cuota mensual:</span>
                  <span className="font-medium">${debtInfo.memberMonthlyFee.toFixed(2)}</span>
                </div>
                
                {/* Meses de retraso */}
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Meses de retraso:</span>
                  <span className={`font-bold ${debtInfo.monthsOverdue > 0 ? 'text-destructive' : 'text-success'}`}>
                    {debtInfo.monthsOverdue} de 12
                  </span>
                </div>
                
                {/* Meses pendientes (listado) */}
                {debtInfo.pendingMonths.length > 0 && (
                  <div className="pt-2 border-t">
                    <div className="text-sm">
                      <span className="text-muted-foreground font-medium">Meses pendientes:</span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {debtInfo.pendingMonths.map((pm) => (
                          <span 
                            key={`${pm.year}-${pm.month}`} 
                            className="inline-block px-2 py-0.5 bg-destructive/10 text-destructive text-xs rounded"
                          >
                            {pm.monthName.substring(0, 3)} {pm.year}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {debtInfo.pendingMonths.length === 0 && (
                  <div className="text-sm text-success font-medium pt-2 border-t">
                    ✓ Este miembro está al día con sus cuotas del año fiscal {debtInfo.fiscalYearLabel}
                  </div>
                )}
                
                {/* Total adeudado */}
                {debtInfo.totalOwed > 0 && (
                  <div className="flex justify-between text-sm pt-2 border-t">
                    <span className="text-muted-foreground">Total adeudado:</span>
                    <span className="font-bold text-destructive text-base">
                      ${debtInfo.totalOwed.toFixed(2)}
                    </span>
                  </div>
                )}

                {/* Cálculo verificable */}
                {debtInfo.totalOwed > 0 && (
                  <div className="text-xs text-muted-foreground">
                    Cálculo: {debtInfo.monthsOverdue} meses × ${debtInfo.memberMonthlyFee.toFixed(2)} = ${debtInfo.totalOwed.toFixed(2)}
                  </div>
                )}
                
                {/* Tesorero firmante */}
                {treasurer && (
                  <div className="pt-2 border-t mt-2">
                    <p className="text-xs text-muted-foreground">Firmará como Tesorero:</p>
                    <p className="text-sm font-medium">{treasurer.degree} {treasurer.full_name}</p>
                  </div>
                )}
                {!treasurer && (
                  <div className="pt-2 border-t mt-2">
                    <p className="text-xs text-destructive">⚠ No hay tesorero asignado en el módulo de Miembros</p>
                  </div>
                )}
              </div>
            )}

            {/* Show message if no member selected */}
            {!selectedMemberId && (
              <div className="rounded-lg border p-4 bg-muted/30 text-center text-sm text-muted-foreground">
                Seleccione un miembro para ver su estado de cuenta
              </div>
            )}

            <div className="flex gap-2">
              <Button
                onClick={handlePreviewPDF}
                variant="outline"
                className="flex-1"
                disabled={!selectedMemberId || !debtInfo || generatingLetter || !treasurer || debtInfo?.monthsOverdue === 0}
              >
                {generatingLetter ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Cargando...
                  </>
                ) : (
                  <>
                    <Eye className="mr-2 h-4 w-4" />
                    Ver PDF
                  </>
                )}
              </Button>
              <Button
                onClick={handleDownloadPDF}
                className="flex-1"
                disabled={!selectedMemberId || !debtInfo || generatingLetter || !treasurer || debtInfo?.monthsOverdue === 0}
              >
                {generatingLetter ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" />
                    Descargar
                  </>
                )}
              </Button>
            </div>
            <Button
              variant="outline"
              className="w-full border-success text-success hover:bg-success hover:text-success-foreground"
              disabled={!selectedMemberId || !debtInfo || debtInfo?.monthsOverdue === 0 || !selectedMember?.phone}
              onClick={() => {
                if (selectedMember && debtInfo && debtInfo.monthsOverdue > 0) {
                  const message = generateDebtReminderMessage(
                    selectedMember.full_name,
                    settings.institution_name,
                    debtInfo.pendingMonths,
                    debtInfo.totalOwed
                  );
                  openWhatsApp(selectedMember.phone || '', message);
                }
              }}
            >
              <MessageCircle className="mr-2 h-4 w-4" />
              Enviar por WhatsApp
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Plantillas de Informes
          </CardTitle>
          <CardDescription>
            Texto institucional que aparece en los informes PDF (se usa exactamente como se escribe)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="monthly-template">Texto para Informe Mensual</Label>
              <Textarea
                id="monthly-template"
                value={monthlyReportTemplate}
                onChange={e => setMonthlyReportTemplate(e.target.value)}
                rows={5}
                placeholder="Texto introductorio del informe mensual..."
              />
              <p className="text-xs text-muted-foreground">
                Este texto se inserta literalmente al inicio del PDF mensual
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="annual-template">Texto para Informe Anual</Label>
              <Textarea
                id="annual-template"
                value={annualReportTemplate}
                onChange={e => setAnnualReportTemplate(e.target.value)}
                rows={5}
                placeholder="Texto introductorio del informe anual..."
              />
              <p className="text-xs text-muted-foreground">
                Este texto se inserta literalmente al inicio del PDF anual
              </p>
            </div>
          </div>

          <Button onClick={handleSaveReportTemplates} className="w-full" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar Plantillas de Informes'}
          </Button>
        </CardContent>
      </Card>

      {/* PDF Preview Dialog */}
      <Dialog open={showPdfPreview} onOpenChange={setShowPdfPreview}>
        <DialogContent className="max-w-4xl h-[85vh] flex flex-col p-0">
          <DialogHeader className="p-4 pb-2">
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Vista Previa del Comunicado
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-hidden p-4 pt-0">
            {pdfPreviewUrl && (
              <iframe
                src={pdfPreviewUrl}
                className="w-full h-full border rounded-lg"
                title="Vista previa del PDF"
              />
            )}
          </div>
          <div className="p-4 pt-2 flex gap-2 justify-end border-t">
            <Button variant="outline" onClick={() => setShowPdfPreview(false)}>
              Cerrar
            </Button>
            <Button onClick={handleDownloadPDF} disabled={generatingLetter}>
              <Download className="mr-2 h-4 w-4" />
              Descargar PDF
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
});

export default Settings;
