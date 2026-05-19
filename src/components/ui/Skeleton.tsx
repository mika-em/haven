'use client'
import React from 'react'

const shimmerKeyframes = `
@keyframes sk-shimmer {
  0%   { background-color: rgba(196,120,128,0.06); }
  50%  { background-color: rgba(196,120,128,0.14); }
  100% { background-color: rgba(196,120,128,0.06); }
}
`

interface SkeletonProps {
  width?: string | number
  height?: string | number
  borderRadius?: string | number
  style?: React.CSSProperties
}

export function Skeleton({
  width,
  height = 16,
  borderRadius = 8,
  style,
}: SkeletonProps) {
  return (
    <>
      <style>{shimmerKeyframes}</style>
      <div
        style={{
          width: width !== undefined ? (typeof width === 'number' ? `${width}px` : width) : '100%',
          height: typeof height === 'number' ? `${height}px` : height,
          borderRadius: typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius,
          animation: 'sk-shimmer 1.4s ease-in-out infinite',
          ...style,
        }}
      />
    </>
  )
}

interface SkeletonCardProps {
  children?: React.ReactNode
}

export function SkeletonCard({ children }: SkeletonCardProps) {
  return (
    <div
      style={{
        width: '100%',
        borderRadius: 20,
        padding: '16px 20px',
        background: 'var(--glass)',
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  )
}

interface SkeletonTextProps {
  width?: string
}

export function SkeletonText({ width = '60%' }: SkeletonTextProps) {
  return (
    <>
      <style>{shimmerKeyframes}</style>
      <div
        style={{
          width,
          height: '14px',
          borderRadius: '7px',
          animation: 'sk-shimmer 1.4s ease-in-out infinite',
        }}
      />
    </>
  )
}
