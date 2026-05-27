/**
 * Component tests for WheelChart.
 */

import React from 'react'
import { render, screen } from '@testing-library/react'
import WheelChart from '@/components/ui/WheelChart'
import { WHEEL_AREAS, DEFAULT_WHEEL_SCORES, type WheelArea } from '@/lib/self'

type MotionPathProps = {
  animate?: { d?: string }
  fill?: string
  fillOpacity?: number | string
  stroke?: string
  strokeWidth?: string | number
}

// Framer Motion mock — reads `d` from the `animate` object (WheelChart uses animate={{d: ...}})
jest.mock('framer-motion', () => ({
  motion: {
    path: ({ animate, fill, fillOpacity, stroke, strokeWidth }: MotionPathProps) =>
      <path d={animate?.d} fill={fill} fillOpacity={fillOpacity != null ? String(fillOpacity) : undefined} stroke={stroke} strokeWidth={strokeWidth != null ? String(strokeWidth) : undefined} />,
    div: (props: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />,
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

describe('WheelChart', () => {
  test('renders an SVG element', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} />)
    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  test('renders 8 wedge paths (one per area)', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} />)
    // Each area renders a motion.path — we look for path elements that aren't circles
    const paths = container.querySelectorAll('path')
    expect(paths.length).toBe(8)
  })

  test('renders 8 area labels by default (size >= 170)', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} size={240} />)
    const texts = container.querySelectorAll('text')
    expect(texts.length).toBe(8)
  })

  test('does not render labels when size < 170', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} size={160} />)
    const texts = container.querySelectorAll('text')
    expect(texts.length).toBe(0)
  })

  test('renders the correct short labels', () => {
    render(<WheelChart scores={DEFAULT_WHEEL_SCORES} size={240} />)
    expect(screen.getByText('Physical')).toBeInTheDocument()
    expect(screen.getByText('Mental')).toBeInTheDocument()
    expect(screen.getByText('Friends')).toBeInTheDocument()
    expect(screen.getByText('Purpose')).toBeInTheDocument()
  })

  test('uses default size of 240 when none provided', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('width')).toBe('240')
    expect(svg?.getAttribute('height')).toBe('240')
  })

  test('respects custom size prop', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} size={320} />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('width')).toBe('320')
    expect(svg?.getAttribute('height')).toBe('320')
  })

  test('renders grid ring circles', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} />)
    // 2 grid circles + 1 center dot = 3 circles total
    const circles = container.querySelectorAll('circle')
    expect(circles.length).toBe(3)
  })

  test('renders focused area with higher opacity style', () => {
    const { container } = render(
      <WheelChart scores={DEFAULT_WHEEL_SCORES} focusedId="career" />
    )
    const paths = container.querySelectorAll('path')
    // fillOpacity 0.88 → DOM attribute "0.88"
    const focusedPath = Array.from(paths).find(p => p.getAttribute('fill-opacity') === '0.88')
    expect(focusedPath).toBeDefined()
  })

  test('renders dimmed areas when a focusedId is set', () => {
    const { container } = render(
      <WheelChart scores={DEFAULT_WHEEL_SCORES} focusedId="career" />
    )
    const paths = container.querySelectorAll('path')
    // 7 non-focused areas should have fillOpacity 0.1
    const dimmedPaths = Array.from(paths).filter(p => p.getAttribute('fill-opacity') === '0.1')
    expect(dimmedPaths.length).toBe(7)
  })

  test('renders completed areas with 0.62 opacity', () => {
    const completed = new Set<WheelArea>(['career', 'finances'])
    const { container } = render(
      <WheelChart scores={DEFAULT_WHEEL_SCORES} completedIds={completed} />
    )
    const paths = container.querySelectorAll('path')
    const donePaths = Array.from(paths).filter(p => p.getAttribute('fill-opacity') === '0.62')
    expect(donePaths.length).toBe(2)
  })

  test('renders all 8 area colors in wedges', () => {
    const { container } = render(<WheelChart scores={DEFAULT_WHEEL_SCORES} />)
    const paths = container.querySelectorAll('path')
    const fills = Array.from(paths).map(p => p.getAttribute('fill'))
    // Each WHEEL_AREA has a distinct color
    WHEEL_AREAS.forEach(area => {
      expect(fills).toContain(area.color)
    })
  })

  test('score of 10 produces a larger radius than score of 1', () => {
    // Indirectly test by checking the "d" attribute differs
    const highScores = Object.fromEntries(WHEEL_AREAS.map(a => [a.id, 10])) as Record<WheelArea, number>
    const lowScores  = Object.fromEntries(WHEEL_AREAS.map(a => [a.id, 1]))  as Record<WheelArea, number>

    const { container: high } = render(<WheelChart scores={highScores} />)
    const { container: low  } = render(<WheelChart scores={lowScores} />)

    const highPaths = Array.from(high.querySelectorAll('path')).map(p => p.getAttribute('d'))
    const lowPaths  = Array.from(low.querySelectorAll('path')).map(p => p.getAttribute('d'))

    expect(highPaths[0]).not.toBe(lowPaths[0])
  })
})
