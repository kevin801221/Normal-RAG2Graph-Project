'use client';

import React, { useEffect, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import GraphLegend, { ENTITY_TYPE_COLORS } from './GraphLegend';

type GraphData = {
  nodes: any[];
  links: any[];
};

export default function GraphView({
  highlightedNodes,
  onNodeClick,
  focusedNodeId,
}: {
  highlightedNodes: string[],
  onNodeClick?: (node: any) => void,
  focusedNodeId?: string,
}) {
  const [data, setData] = useState<GraphData>({ nodes: [], links: [] });
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const fgRef = useRef<any>();
  const containerRef = useRef<HTMLDivElement>(null);

  // 根據 focusedNodeId 計算一跳鄰居與相連的 link
  const { neighborIds, focusedLinkSet } = React.useMemo(() => {
    if (!focusedNodeId) {
      return { neighborIds: new Set<string>(), focusedLinkSet: new Set<string>() };
    }
    const nIds = new Set<string>();
    const linkKeys = new Set<string>();
    for (const l of data.links) {
      // link.source/target 可能是 id 字串或 node 物件（force-graph 執行期會被替換成 node 物件）
      const srcId = typeof l.source === 'object' ? l.source.id : l.source;
      const tgtId = typeof l.target === 'object' ? l.target.id : l.target;
      if (srcId === focusedNodeId) {
        nIds.add(tgtId);
        linkKeys.add(`${srcId}->${tgtId}`);
      } else if (tgtId === focusedNodeId) {
        nIds.add(srcId);
        linkKeys.add(`${srcId}->${tgtId}`);
      }
    }
    return { neighborIds: nIds, focusedLinkSet: linkKeys };
  }, [focusedNodeId, data.links]);

  const isFocused = (id: string) => id === focusedNodeId;
  const isNeighbor = (id: string) => neighborIds.has(id);
  const isDim = (id: string) =>
    !!focusedNodeId && !isFocused(id) && !isNeighbor(id);

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/v1/graph')
      .then(res => res.json())
      .then(d => {
        setData(d);
      })
      .catch(e => console.error(e));
  }, []);

  useEffect(() => {
    if (containerRef.current) {
        setDimensions({
            width: containerRef.current.clientWidth,
            height: containerRef.current.clientHeight
        });
    }
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full relative">
      {(data.nodes.length > 0) ? (
        <ForceGraph2D
            ref={fgRef}
            width={dimensions.width}
            height={dimensions.height}
            graphData={data}
            nodeLabel={(node: any) => `${node.name} [${node.type ?? 'Unknown'}]`}
            onNodeClick={(node) => onNodeClick && onNodeClick(node)}
            nodeColor={(node: any) => {
              if (isFocused(node.id)) return '#ffd700';               // 焦點：亮金
              if (isNeighbor(node.id)) {
                return ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
              }
              if (highlightedNodes.includes(node.id)) return '#fcd34d'; // query 高亮：淡金
              if (isDim(node.id)) return '#475569';                   // dim: slate-600
              return ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
            }}
            nodeCanvasObject={(node: any, ctx, globalScale) => {
                const label = node.name;
                const fontSize = 14 / globalScale;
                ctx.font = `${fontSize}px Sans-Serif`;

                const focused = isFocused(node.id);
                const neighbor = isNeighbor(node.id);
                const queryHit = highlightedNodes.includes(node.id);
                const dim = isDim(node.id);

                let nodeColor: string;
                let radius = 5;
                if (focused) {
                  nodeColor = '#ffd700';
                  radius = 8;
                } else if (neighbor) {
                  nodeColor = ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
                  radius = 6;
                } else if (queryHit) {
                  nodeColor = '#fcd34d';
                } else if (dim) {
                  nodeColor = '#475569';
                } else {
                  nodeColor = ENTITY_TYPE_COLORS[node.type] ?? ENTITY_TYPE_COLORS.Unknown;
                }

                ctx.beginPath();
                ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI, false);
                ctx.fillStyle = nodeColor;
                ctx.fill();

                if (focused) {
                  ctx.lineWidth = 2 / globalScale;
                  ctx.strokeStyle = '#ffffff';
                  ctx.stroke();
                }

                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                if (dim) {
                  ctx.fillStyle = '#64748b';
                } else if (focused) {
                  ctx.fillStyle = '#ffffff';
                } else {
                  ctx.fillStyle = '#cbd5e1';
                }
                ctx.fillText(label, node.x, node.y + radius + 3);
            }}
            linkColor={(link: any) => {
              if (!focusedNodeId) return 'rgba(255,255,255,0.15)';
              const srcId = typeof link.source === 'object' ? link.source.id : link.source;
              const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
              const key = `${srcId}->${tgtId}`;
              if (focusedLinkSet.has(key)) return 'rgba(255, 215, 0, 0.9)';
              return 'rgba(255,255,255,0.05)';
            }}
            linkWidth={(link: any) => {
              if (!focusedNodeId) return 1;
              const srcId = typeof link.source === 'object' ? link.source.id : link.source;
              const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
              return focusedLinkSet.has(`${srcId}->${tgtId}`) ? 2.5 : 0.5;
            }}
            linkDirectionalArrowLength={3.5}
            linkDirectionalArrowRelPos={1}
            d3VelocityDecay={0.3}
        />
      ) : (
        <div className="flex items-center justify-center h-full text-slate-500">
            Currently no Knowledge Graph available.
        </div>
      )}
      {data.nodes.length > 0 && <GraphLegend />}
    </div>
  );
}
