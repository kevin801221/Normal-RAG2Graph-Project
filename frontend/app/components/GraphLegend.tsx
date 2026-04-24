'use client';

import React from 'react';

export const ENTITY_TYPE_COLORS: Record<string, string> = {
  Person: '#EF4444',       // 紅
  Organization: '#3B82F6', // 藍
  Location: '#10B981',     // 綠
  Concept: '#F59E0B',      // 黃橙
  Event: '#8B5CF6',        // 紫
  Product: '#EC4899',      // 粉
  Unknown: '#6B7280',      // 灰（fallback）
};

export default function GraphLegend() {
  const entries = Object.entries(ENTITY_TYPE_COLORS).filter(
    ([key]) => key !== 'Unknown',
  );

  return (
    <div className="absolute bottom-4 left-4 bg-slate-900/80 backdrop-blur-sm border border-slate-700 rounded-lg p-3 text-xs text-slate-200 shadow-lg">
      <div className="font-semibold mb-2 text-slate-100">Entity Types</div>
      <ul className="space-y-1">
        {entries.map(([type, color]) => (
          <li key={type} className="flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span>{type}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
