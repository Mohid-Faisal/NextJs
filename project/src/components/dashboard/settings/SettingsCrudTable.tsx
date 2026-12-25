"use client";

import type { ReactNode } from "react";
import { Edit3, MoreVertical, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface SettingsCrudColumn<T> {
  id: string;
  header: string;
  cell: (item: T) => ReactNode;
  className?: string;
}

export interface SettingsCrudTableProps<T extends { id: number | string }> {
  title: string;
  description: string;
  addLabel: string;
  onAdd: () => void;
  items: T[];
  columns: SettingsCrudColumn<T>[];
  onEdit: (item: T) => void;
  onDelete: (item: T) => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  emptyMessage?: string;
  embedded?: boolean;
}

export function SettingsCrudTable<T extends { id: number | string }>({
  title,
  description,
  addLabel,
  onAdd,
  items,
  columns,
  onEdit,
  onDelete,
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  emptyMessage = "No items configured yet.",
  embedded = false,
}: SettingsCrudTableProps<T>) {
  const addButton = (
    <Button type="button" onClick={onAdd} className="bg-[#4F46E5] hover:bg-[#4338CA] text-white gap-1.5 text-sm font-semibold px-4 rounded-lg">
      <Plus className="w-4 h-4" />
      {addLabel}
    </Button>
  );

  const body = (
    <>
      {onSearchChange && (
        <div className="relative w-full max-w-sm mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input placeholder={searchPlaceholder} value={search ?? ""} onChange={(e) => onSearchChange(e.target.value)} className="pl-9 text-sm rounded-lg" />
        </div>
      )}
      <div className="overflow-x-auto border border-gray-100 dark:border-zinc-800 rounded-xl">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-zinc-800/40 text-xs font-bold text-gray-500 dark:text-zinc-400 border-b border-gray-100 dark:border-zinc-800">
              {columns.map((col) => <th key={col.id} className="px-5 py-3.5">{col.header}</th>)}
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-zinc-800 text-sm text-gray-700 dark:text-zinc-300">
            {items.length === 0 ? (
              <tr><td colSpan={columns.length + 1} className="px-5 py-8 text-center text-muted-foreground">{emptyMessage}</td></tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/20">
                  {columns.map((col) => <td key={col.id} className={col.className ?? "px-5 py-4"}>{col.cell(item)}</td>)}
                  <td className="px-5 py-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-gray-400 hover:text-gray-700 dark:hover:text-white">
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onEdit(item)} className="gap-2 cursor-pointer">
                          <Edit3 className="w-3.5 h-3.5" />Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onDelete(item)} className="gap-2 text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );

  if (embedded) {
    return (
      <div>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">{title}</h3>
            <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
          </div>
          {addButton}
        </div>
        {body}
      </div>
    );
  }

  return (
    <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
      <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-100 dark:border-zinc-800/60 pb-5 gap-4">
        <div>
          <CardTitle className="text-xl font-bold">{title}</CardTitle>
          <CardDescription className="mt-1">{description}</CardDescription>
        </div>
        {addButton}
      </CardHeader>
      <CardContent className="pt-6">{body}</CardContent>
    </Card>
  );
}
