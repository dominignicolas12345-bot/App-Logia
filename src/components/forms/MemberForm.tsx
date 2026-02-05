import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';

interface MemberFormProps {
  member?: {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    degree: string | null;
    status: string | null;
    treasury_amount?: number | null;
    is_treasurer?: boolean | null;
    cedula?: string | null;
    address?: string | null;
    join_date?: string | null;
    birth_date?: string | null;
  };
  onSuccess: () => void;
  onCancel: () => void;
}

const GRADE_OPTIONS = [
  { value: 'aprendiz', label: 'Aprendiz' },
  { value: 'companero', label: 'Compañero' },
  { value: 'maestro', label: 'Maestro' },
];

const STATUS_OPTIONS = [
  { value: 'activo', label: 'Activo' },
  { value: 'inactivo', label: 'Inactivo' },
];

export default function MemberForm({ member, onSuccess, onCancel }: MemberFormProps) {
  const [formData, setFormData] = useState({
    full_name: member?.full_name || '',
    phone: member?.phone || '',
    email: member?.email || '',
    degree: member?.degree || 'aprendiz',
    status: member?.status || 'activo',
    treasury_amount: member?.treasury_amount?.toString() || '',
    is_treasurer: member?.is_treasurer || false,
    cedula: member?.cedula || '',
    address: member?.address || '',
    join_date: member?.join_date || '',
    birth_date: member?.birth_date || '',
  });
  const [loading, setLoading] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [defaultFee, setDefaultFee] = useState(50);
  const [treasurerExists, setTreasurerExists] = useState(false);
  const { toast } = useToast();

  // Load settings to get default monthly fee
  useEffect(() => {
    const loadData = async () => {
      setLoadingSettings(true);
      
      // Load settings for default fee
      const { data: settings } = await supabase
        .from('settings')
        .select('monthly_fee_base')
        .eq('id', 'default')
        .maybeSingle();
      
      const fee = settings?.monthly_fee_base || 50;
      setDefaultFee(fee);
      
      // If creating new member, set the treasury_amount from settings
      if (!member) {
        setFormData(prev => ({ ...prev, treasury_amount: fee.toString() }));
      }
      
      // Check if treasurer exists (excluding current member if editing)
      const treasurerQuery = supabase
        .from('members')
        .select('id')
        .eq('is_treasurer', true)
        .eq('status', 'activo');
      
      if (member) {
        treasurerQuery.neq('id', member.id);
      }
      
      const { data: treasurerData } = await treasurerQuery;
      setTreasurerExists((treasurerData?.length || 0) > 0);
      
      setLoadingSettings(false);
    };
    
    loadData();
  }, [member]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation
    if (!formData.full_name.trim()) {
      toast({
        title: 'Error',
        description: 'El nombre completo es obligatorio',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.cedula.trim()) {
      toast({
        title: 'Error',
        description: 'La cédula es obligatoria',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.join_date) {
      toast({
        title: 'Error',
        description: 'La fecha de ingreso es obligatoria',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);

    try {
      const dataToSave = {
        full_name: formData.full_name.trim(),
        phone: formData.phone || null,
        email: formData.email || null,
        degree: formData.degree,
        status: formData.status,
        treasury_amount: parseFloat(formData.treasury_amount) || defaultFee,
        is_treasurer: formData.is_treasurer,
        cedula: formData.cedula.trim() || null,
        address: formData.address.trim() || null,
        join_date: formData.join_date || null,
        birth_date: formData.birth_date || null,
      };

      if (member) {
        const { error } = await supabase
          .from('members')
          .update(dataToSave)
          .eq('id', member.id);

        if (error) throw error;

        toast({
          title: 'Éxito',
          description: 'Miembro actualizado correctamente',
        });
      } else {
        const { error } = await supabase
          .from('members')
          .insert([dataToSave]);

        if (error) throw error;

        toast({
          title: 'Éxito',
          description: 'Miembro creado correctamente',
        });
      }

      onSuccess();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'No se pudo guardar el miembro',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  if (loadingSettings) {
    return (
      <div className="flex items-center justify-center py-8">
        <span className="text-muted-foreground">Cargando...</span>
      </div>
    );
  }

  // Determine if we should show the treasurer checkbox
  // Only show if: no treasurer exists, OR current member is the treasurer
  const showTreasurerCheckbox = !treasurerExists || member?.is_treasurer;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="full_name">Nombre Completo *</Label>
        <Input
          id="full_name"
          required
          value={formData.full_name}
          onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="cedula">Cédula *</Label>
          <Input
            id="cedula"
            required
            value={formData.cedula}
            onChange={(e) => setFormData({ ...formData, cedula: e.target.value })}
            placeholder="Ej: 1712345678"
          />
        </div>

        <div>
          <Label htmlFor="degree">Grado *</Label>
          <Select 
            value={formData.degree} 
            onValueChange={(value) => setFormData({ ...formData, degree: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GRADE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label htmlFor="address">Dirección</Label>
        <Input
          id="address"
          value={formData.address}
          onChange={(e) => setFormData({ ...formData, address: e.target.value })}
          placeholder="Dirección completa"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="join_date">Fecha de Ingreso *</Label>
          <Input
            id="join_date"
            type="date"
            required
            value={formData.join_date}
            onChange={(e) => setFormData({ ...formData, join_date: e.target.value })}
          />
        </div>

        <div>
          <Label htmlFor="birth_date">Fecha de Nacimiento</Label>
          <Input
            id="birth_date"
            type="date"
            value={formData.birth_date}
            onChange={(e) => setFormData({ ...formData, birth_date: e.target.value })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            placeholder="ejemplo@email.com"
          />
        </div>

        <div>
          <Label htmlFor="phone">Teléfono</Label>
          <Input
            id="phone"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            placeholder="Ej: +593 99 123 4567"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="treasury_amount">Monto para Tesorería ($)</Label>
          <Input
            id="treasury_amount"
            type="number"
            step="0.01"
            min="0"
            value={formData.treasury_amount}
            onChange={(e) => setFormData({ ...formData, treasury_amount: e.target.value })}
            placeholder={defaultFee.toString()}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Por defecto: ${defaultFee.toFixed(2)} (de Configuración)
          </p>
        </div>

        <div>
          <Label htmlFor="status">Estado</Label>
          <Select 
            value={formData.status} 
            onValueChange={(value) => setFormData({ ...formData, status: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {showTreasurerCheckbox && (
        <div className="flex items-center space-x-2 pt-2 border-t">
          <Checkbox
            id="is_treasurer"
            checked={formData.is_treasurer}
            onCheckedChange={(checked) => setFormData({ ...formData, is_treasurer: checked === true })}
          />
          <div className="grid gap-1.5 leading-none">
            <Label
              htmlFor="is_treasurer"
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              Es Tesorero
            </Label>
            <p className="text-xs text-muted-foreground">
              El tesorero firma los comunicados y documentos oficiales
            </p>
          </div>
        </div>
      )}

      {treasurerExists && !member?.is_treasurer && (
        <div className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
          Ya existe un tesorero activo en el sistema. Solo puede haber un tesorero a la vez.
        </div>
      )}

      <div className="flex gap-2 justify-end pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? 'Guardando...' : (member ? 'Actualizar' : 'Crear')}
        </Button>
      </div>
    </form>
  );
}