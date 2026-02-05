import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DollarSign, TrendingUp, TrendingDown, Users, AlertCircle, Calendar, Receipt, Cake, MessageCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDataCache } from '@/hooks/useDataCache';
import { useMemo, memo } from 'react';
import { useBirthdayMembers, generateBirthdayWhatsAppLink } from '@/hooks/useBirthdayMembers';

interface Notification {
  id: string;
  type: 'extraordinary_fee' | 'pending_expense' | 'birthday';
  title: string;
  description: string;
  route: string;
  count?: number;
}

// Memoized stat card for performance
const StatCard = memo(function StatCard({ 
  title, 
  value, 
  icon: Icon, 
  iconColor,
  valueColor,
  subtitle,
  onClick
}: { 
  title: string; 
  value: string | number; 
  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  valueColor?: string;
  subtitle?: string;
  onClick?: () => void;
}) {
  return (
    <Card 
      className={onClick ? 'cursor-pointer hover:bg-muted/50 transition-colors' : ''} 
      onClick={onClick}
    >
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className={`h-4 w-4 ${iconColor || 'text-muted-foreground'}`} />
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${valueColor || ''}`}>{value}</div>
        {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
      </CardContent>
    </Card>
  );
});

function Dashboard() {
  const navigate = useNavigate();
  const { summary, members } = useDataCache();
  const birthdayMembers = useBirthdayMembers(members);

  // Build notifications from pre-computed summary - memoized
  const notifications = useMemo<Notification[]>(() => {
    const notifs: Notification[] = [];
    
    if (birthdayMembers.length > 0) {
      const names = birthdayMembers.map(m => m.full_name.split(' ')[0]).join(', ');
      notifs.push({
        id: 'birthdays',
        type: 'birthday',
        title: '🎂 Cumpleaños Hoy',
        description: birthdayMembers.length === 1 
          ? `¡${names} cumple años hoy! Envíe una felicitación.`
          : `${birthdayMembers.length} hermanos cumplen años hoy: ${names}`,
        route: '/members',
        count: birthdayMembers.length
      });
    }
    
    if (summary && summary.pendingPayments > 0) {
      notifs.push({
        id: 'pending-payments',
        type: 'pending_expense',
        title: 'Pagos Pendientes',
        description: `Hay ${summary.pendingPayments} pago(s) mensual(es) pendiente(s)`,
        route: '/treasury',
        count: summary.pendingPayments
      });
    }

    return notifs;
  }, [summary, birthdayMembers]);

  // Use pre-computed summary for instant display
  const stats = summary || {
    totalIncome: 0,
    totalExpenses: 0,
    totalExtraordinaryIncome: 0,
    balance: 0,
    memberCount: 0,
    pendingPayments: 0
  };

  const pendingCount = stats.pendingPayments;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl font-bold">Dashboard</h1>
        <p className="mt-2 text-xl text-muted-foreground">Sistema de Gestión de Logia</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Ingresos"
          value={`$${stats.totalIncome.toFixed(2)}`}
          icon={TrendingUp}
          iconColor="text-success"
          subtitle="Cuotas + Extraordinarios"
        />

        <StatCard
          title="Total Gastos"
          value={`$${stats.totalExpenses.toFixed(2)}`}
          icon={TrendingDown}
          iconColor="text-destructive"
        />

        <StatCard
          title="Cuotas Extraordinarias"
          value={`$${stats.totalExtraordinaryIncome.toFixed(2)}`}
          icon={TrendingUp}
        />

        <StatCard
          title="Pagos Pendientes"
          value={pendingCount}
          icon={AlertCircle}
          iconColor={pendingCount > 0 ? 'text-warning' : undefined}
          valueColor={pendingCount > 0 ? 'text-warning' : undefined}
          subtitle={pendingCount > 0 ? 'Click para ver detalles' : undefined}
          onClick={pendingCount > 0 ? () => navigate('/treasury') : undefined}
        />

        <StatCard
          title="Balance"
          value={`$${stats.balance.toFixed(2)}`}
          icon={DollarSign}
          iconColor="text-accent"
          valueColor={stats.balance >= 0 ? 'text-success' : 'text-destructive'}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Miembros Activos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold">{stats.memberCount}</div>
            <p className="text-sm text-muted-foreground mt-1">
              Hermanos activos registrados
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              Alertas y Notificaciones
            </CardTitle>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No hay notificaciones pendientes
              </p>
            ) : (
              <div className="space-y-3">
                {notifications.map(notification => (
                  <div 
                    key={notification.id} 
                    className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors" 
                  >
                    {notification.type === 'birthday' ? (
                      <Cake className="h-5 w-5 text-accent mt-0.5 flex-shrink-0" />
                    ) : notification.type === 'extraordinary_fee' ? (
                      <Calendar className="h-5 w-5 text-warning mt-0.5 flex-shrink-0" />
                    ) : (
                      <Receipt className="h-5 w-5 text-destructive mt-0.5 flex-shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium truncate">{notification.title}</span>
                        {notification.count && (
                          <Badge variant="secondary" className="flex-shrink-0">
                            {notification.count}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {notification.description}
                      </p>
                      
                      {/* Birthday action buttons */}
                      {notification.type === 'birthday' && birthdayMembers.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {birthdayMembers.map(member => (
                            member.phone && (
                              <Button
                                key={member.id}
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1 bg-success/10 border-success/30 hover:bg-success/20"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(generateBirthdayWhatsAppLink(member), '_blank');
                                }}
                              >
                                <MessageCircle className="h-3 w-3" />
                                {member.full_name.split(' ')[0]}
                              </Button>
                            )
                          ))}
                        </div>
                      )}
                    </div>
                    
                    {notification.type !== 'birthday' && (
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="flex-shrink-0"
                        onClick={() => navigate(notification.route)}
                      >
                        Ver
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default Dashboard;
