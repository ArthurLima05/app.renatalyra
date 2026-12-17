/* eslint-disable @typescript-eslint/no-explicit-any, react-refresh/only-export-components -- a tabela ainda não está nos tipos gerados do Supabase */
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { DEMO_MODE } from '@/lib/demoMode';
import { categoryColorDot, categoryColorStyle, type AppointmentCategory } from '@/lib/appointment-categories';
import { DemoAppointmentCategoriesProvider } from './AppointmentCategoriesContext.demo';
import {
  AppointmentCategoriesContext,
  type AppointmentCategoriesContextType,
  useAppointmentCategories,
} from './base/appointmentCategoriesContextBase';

export { useAppointmentCategories };

const db = supabase as any;

const AppointmentCategoriesProviderReal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { toast } = useToast();
  const [categories, setCategories] = useState<AppointmentCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const { data, error } = await db
      .from('appointment_categories')
      .select('id, name, color, position')
      .order('position', { ascending: true })
      .order('name', { ascending: true });
    if (error) console.error('Erro ao carregar etiquetas:', error);
    else setCategories(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const fail = (title: string, error: { message: string; code?: string }) => {
    const description = error.code === '23505' ? 'Já existe uma etiqueta com esse nome.' : error.message;
    toast({ title, description, variant: 'destructive' });
    throw error;
  };

  const addCategory = async (name: string, color: string) => {
    const position = Math.max(0, ...categories.map((c) => c.position)) + 1;
    const { error } = await db.from('appointment_categories').insert({ name: name.trim(), color, position });
    if (error) fail('Erro ao criar a etiqueta', error);
    await reload();
  };

  const updateCategory = async (id: string, data: { name: string; color: string }) => {
    const before = categories.find((c) => c.id === id);
    const name = data.name.trim();
    const { error } = await db.from('appointment_categories').update({ name, color: data.color }).eq('id', id);
    if (error) fail('Erro ao salvar a etiqueta', error);
    // A consulta guarda o nome da etiqueta: ao renomear, leva as consultas junto.
    if (before && before.name !== name) {
      const { error: apptError } = await db.from('appointments').update({ category: name }).eq('category', before.name);
      if (apptError) fail('Etiqueta renomeada, mas as consultas não foram atualizadas', apptError);
    }
    await reload();
  };

  const deleteCategory = async (id: string) => {
    const cat = categories.find((c) => c.id === id);
    const { error } = await db.from('appointment_categories').delete().eq('id', id);
    if (error) fail('Erro ao excluir a etiqueta', error);
    if (cat) await db.from('appointments').update({ category: null }).eq('category', cat.name);
    await reload();
  };

  const find = (name?: string | null) =>
    name ? categories.find((c) => c.name.toLowerCase() === name.toLowerCase()) : undefined;

  const value: AppointmentCategoriesContextType = {
    categories,
    loading,
    addCategory,
    updateCategory,
    deleteCategory,
    styleFor: (name) => categoryColorStyle(find(name)?.color),
    dotFor: (name) => categoryColorDot(find(name)?.color),
  };

  return <AppointmentCategoriesContext.Provider value={value}>{children}</AppointmentCategoriesContext.Provider>;
};

export const AppointmentCategoriesProvider = DEMO_MODE ? DemoAppointmentCategoriesProvider : AppointmentCategoriesProviderReal;
