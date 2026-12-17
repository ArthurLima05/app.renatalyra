import { createContext, useContext } from 'react';
import type { AppointmentCategory } from '@/lib/appointment-categories';

export interface AppointmentCategoriesContextType {
  categories: AppointmentCategory[];
  loading: boolean;
  addCategory: (name: string, color: string) => Promise<void>;
  /** Renomeia e/ou troca a cor. Ao renomear, as consultas com o nome antigo passam para o novo. */
  updateCategory: (id: string, data: { name: string; color: string }) => Promise<void>;
  /** Exclui a etiqueta; as consultas que a usavam ficam sem etiqueta. */
  deleteCategory: (id: string) => Promise<void>;
  /** Fundo/texto da consulta pela etiqueta (nome salvo na consulta). */
  styleFor: (name?: string | null) => { backgroundColor: string; color: string };
  /** Cor forte da etiqueta (bolinha). */
  dotFor: (name?: string | null) => string;
}

export const AppointmentCategoriesContext = createContext<AppointmentCategoriesContextType | undefined>(undefined);

export const useAppointmentCategories = () => {
  const ctx = useContext(AppointmentCategoriesContext);
  if (!ctx) throw new Error('useAppointmentCategories must be used within AppointmentCategoriesProvider');
  return ctx;
};
