'use client';

import React, { useEffect, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';

type GraphData = {
  nodes: any[];
  links: any[];
};

export default function GraphView({ 
  highlightedNodes, 
  onNodeClick 
}: { 
  highlightedNodes: string[],
  onNodeClick?: (node: any) => void
}) {
  const [data, setData] = useState<GraphData>({ nodes: [], links: [] });
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const fgRef = useRef<any>();
  const containerRef = useRef<HTMLDivElement>(null);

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
            nodeLabel="name"
            onNodeClick={(node) => onNodeClick && onNodeClick(node)}
            nodeColor={(node: any) => highlightedNodes.includes(node.id) ? '#ffd700' : '#818cf8'}
            nodeCanvasObject={(node: any, ctx, globalScale) => {
                const label = node.name;
                const fontSize = 14 / globalScale;
                ctx.font = `${fontSize}px Sans-Serif`;
                
                const isHighlighted = highlightedNodes.includes(node.id);
                const nodeColor = isHighlighted ? '#ffd700' : '#818cf8';
                
                ctx.beginPath();
                ctx.arc(node.x, node.y, 5, 0, 2 * Math.PI, false);
                ctx.fillStyle = nodeColor;
                ctx.fill();
                
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = isHighlighted ? '#ffffff' : '#cbd5e1';
                ctx.fillText(label, node.x, node.y + 8);
            }}
            linkColor={() => 'rgba(255,255,255,0.15)'}
            linkDirectionalArrowLength={3.5}
            linkDirectionalArrowRelPos={1}
            d3VelocityDecay={0.3}
        />
      ) : (
        <div className="flex items-center justify-center h-full text-slate-500">
            Currently no Knowledge Graph available.
        </div>
      )}
    </div>
  );
}
