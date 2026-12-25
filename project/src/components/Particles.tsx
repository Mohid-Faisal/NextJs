"use client";

import React, { useMemo } from "react";

interface ParticlesProps {
  particleCount?: number;
  particleSpread?: number;
  speed?: number;
  particleColors?: string[];
  moveParticlesOnHover?: boolean;
  particleHoverFactor?: number;
  alphaParticles?: boolean;
  particleBaseSize?: number;
  sizeRandomness?: number;
  cameraDistance?: number;
  disableRotation?: boolean;
  pixelRatio?: number;
  className?: string;
}

const DEFAULT_COLORS = ["#ffffff", "#4f8fff", "#a78bfa"];

const Particles: React.FC<ParticlesProps> = ({ particleCount = 60, particleColors = DEFAULT_COLORS, alphaParticles = true, className = "" }) => {
  const dots = useMemo(() => {
    const count = Math.min(Math.max(particleCount, 12), 80);
    const palette = particleColors.length > 0 ? particleColors : DEFAULT_COLORS;
    return Array.from({ length: count }, (_, i) => ({
      left: `${(i * 37.3 + 11) % 100}%`,
      top: `${(i * 53.7 + 7) % 100}%`,
      size: 1.5 + (i % 3) * 0.9,
      opacity: alphaParticles ? 0.25 + ((i * 17) % 55) / 100 : 0.75,
      backgroundColor: palette[i % palette.length],
      animationDelay: `${(i % 7) * 0.6}s`,
      animationDuration: `${4 + (i % 5) * 1.4}s`,
    }));
  }, [particleCount, particleColors, alphaParticles]);

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`} aria-hidden="true">
      {dots.map((d, idx) => (
        <span key={idx} className="absolute rounded-full animate-pulse" style={{ ...d, width: d.size, height: d.size }} />
      ))}
    </div>
  );
};

export default Particles;
