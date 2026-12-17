import React, { useCallback, useState } from 'react';
import { categoryColorDot, categoryColorStyle, type AppointmentCategory } from '@/lib/appointment-categories';
import { AppointmentCategoriesContext, type AppointmentCategoriesContextType } from './base/appointmentCategoriesContextBase';

export const DemoAppointmentCategoriesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [categories, setCategories] = useState<AppointmentCategory[]>([]);

  const find = useCallback(
    (name?: string | null) => (name ? categories.find((c) => c.name.toLowerCase() === name.toLowerCase()) : undefined),
    [categories],
  );

  const value: AppointmentCategoriesContextType = {
    categories,
    loading: false,
    addCategory: async (name, color) => {
      setCategories((prev) => [...prev, { id: crypto.randomUUID(), name: name.trim(), color, position: prev.length + 1 }]);
    },
    updateCategory: async (id, data) => {
      setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: data.name.trim(), color: data.color } : c)));
    },
    deleteCategory: async (id) => {
      setCategories((prev) => prev.filter((c) => c.id !== id));
    },
    styleFor: (name) => categoryColorStyle(find(name)?.color),
    dotFor: (name) => categoryColorDot(find(name)?.color),
  };

  return <AppointmentCategoriesContext.Provider value={value}>{children}</AppointmentCategoriesContext.Provider>;
};
