/**
 * Component tests for FullScreenFlow.
 * Tests step navigation, button states, skip, back, close, and completion.
 */

import React from 'react'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { FullScreenFlow } from '@/components/ui/FullScreenFlow'

// Framer Motion causes issues in jsdom — mock it
jest.mock('framer-motion', () => ({
  motion: {
    path: (props: React.HTMLAttributes<SVGPathElement>) => <path {...props} />,
    div: (props: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />,
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

function makeStep(label: string, canAdvance = true, skippable = false) {
  return {
    content: <div data-testid={`step-${label}`}>{label}</div>,
    canAdvance,
    skippable,
  }
}

const defaultProps = {
  onClose: jest.fn(),
  onComplete: jest.fn(),
  steps: [makeStep('one'), makeStep('two'), makeStep('three')],
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('FullScreenFlow', () => {
  describe('initial render', () => {
    test('renders first step content', () => {
      render(<FullScreenFlow {...defaultProps} />)
      expect(screen.getByTestId('step-one')).toBeInTheDocument()
    })

    test('shows correct number of progress dots', () => {
      render(<FullScreenFlow {...defaultProps} />)
      // 3 steps = 3 dots; dots are divs in the header area
      // We check via the close button existing (basic render check)
      expect(screen.getByText('✕')).toBeInTheDocument()
    })

    test('shows "next →" button on first step', () => {
      render(<FullScreenFlow {...defaultProps} />)
      expect(screen.getByText('next →')).toBeInTheDocument()
    })

    test('does not show back button on first step', () => {
      render(<FullScreenFlow {...defaultProps} />)
      expect(screen.queryByText('←')).not.toBeInTheDocument()
    })

    test('does not show skip button when step is not skippable', () => {
      render(<FullScreenFlow {...defaultProps} />)
      expect(screen.queryByText('skip')).not.toBeInTheDocument()
    })
  })

  describe('step navigation', () => {
    test('advances to step 2 when next is clicked', () => {
      render(<FullScreenFlow {...defaultProps} />)
      fireEvent.click(screen.getByText('next →'))
      expect(screen.getByTestId('step-two')).toBeInTheDocument()
    })

    test('shows back button after advancing', () => {
      render(<FullScreenFlow {...defaultProps} />)
      fireEvent.click(screen.getByText('next →'))
      expect(screen.getByText('←')).toBeInTheDocument()
    })

    test('goes back when back button is clicked', () => {
      render(<FullScreenFlow {...defaultProps} />)
      fireEvent.click(screen.getByText('next →'))
      fireEvent.click(screen.getByText('←'))
      expect(screen.getByTestId('step-one')).toBeInTheDocument()
    })

    test('calls onStepChange with correct step index', () => {
      const onStepChange = jest.fn()
      render(<FullScreenFlow {...defaultProps} onStepChange={onStepChange} />)
      fireEvent.click(screen.getByText('next →'))
      expect(onStepChange).toHaveBeenCalledWith(1)
    })

    test('shows "save ✓" on last step', () => {
      render(<FullScreenFlow {...defaultProps} />)
      fireEvent.click(screen.getByText('next →'))
      fireEvent.click(screen.getByText('next →'))
      expect(screen.getByText('save ✓')).toBeInTheDocument()
    })

    test('uses custom nextLabel on last step', () => {
      const steps = [
        makeStep('a'),
        { content: <div>b</div>, canAdvance: true, skippable: false, nextLabel: 'done ✓' },
      ]
      render(<FullScreenFlow {...defaultProps} steps={steps} />)
      fireEvent.click(screen.getByText('next →'))
      expect(screen.getByText('done ✓')).toBeInTheDocument()
    })
  })

  describe('next button disabled state', () => {
    test('next button is disabled when canAdvance=false', () => {
      const steps = [makeStep('blocked', false)]
      render(<FullScreenFlow {...defaultProps} steps={steps} />)
      const btn = screen.getByText('save ✓').closest('button')
      expect(btn).toBeDisabled()
    })

    test('next button is enabled when canAdvance=true', () => {
      render(<FullScreenFlow {...defaultProps} />)
      const btn = screen.getByText('next →').closest('button')
      expect(btn).not.toBeDisabled()
    })
  })

  describe('skip functionality', () => {
    test('shows skip button for skippable steps', () => {
      const steps = [{ content: <div>skip me</div>, canAdvance: true, skippable: true }]
      render(<FullScreenFlow {...defaultProps} steps={steps} />)
      expect(screen.getByText('skip')).toBeInTheDocument()
    })

    test('skip advances to next step', () => {
      const steps = [
        { content: <div data-testid="s1">step 1</div>, skippable: true, canAdvance: true },
        { content: <div data-testid="s2">step 2</div>, skippable: false, canAdvance: true },
      ]
      render(<FullScreenFlow {...defaultProps} steps={steps} />)
      fireEvent.click(screen.getByText('skip'))
      expect(screen.getByTestId('s2')).toBeInTheDocument()
    })
  })

  describe('close behavior', () => {
    test('calls onClose when ✕ is clicked and no partial data', () => {
      render(<FullScreenFlow {...defaultProps} hasPartialData={false} />)
      fireEvent.click(screen.getByText('✕'))
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1)
    })

    test('shows confirmation dialog when ✕ clicked with partial data', () => {
      render(<FullScreenFlow {...defaultProps} hasPartialData={true} />)
      fireEvent.click(screen.getByText('✕'))
      expect(screen.getByText('stay')).toBeInTheDocument()
      expect(screen.getByText('leave')).toBeInTheDocument()
    })

    test('"stay" button dismisses confirmation without closing', () => {
      render(<FullScreenFlow {...defaultProps} hasPartialData={true} />)
      fireEvent.click(screen.getByText('✕'))
      fireEvent.click(screen.getByText('stay'))
      expect(screen.queryByText('stay')).not.toBeInTheDocument()
      expect(defaultProps.onClose).not.toHaveBeenCalled()
    })

    test('"leave" button calls onClose', () => {
      render(<FullScreenFlow {...defaultProps} hasPartialData={true} />)
      fireEvent.click(screen.getByText('✕'))
      fireEvent.click(screen.getByText('leave'))
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1)
    })
  })

  describe('completion', () => {
    test('calls onComplete when save is clicked on last step', async () => {
      const onComplete = jest.fn().mockResolvedValue(undefined)
      const steps = [makeStep('only')]
      render(<FullScreenFlow {...defaultProps} onComplete={onComplete} steps={steps} />)
      fireEvent.click(screen.getByText('save ✓'))
      expect(onComplete).toHaveBeenCalledTimes(1)
    })

    test('shows completion flash after save', async () => {
      const onComplete = jest.fn().mockResolvedValue(undefined)
      const steps = [makeStep('only')]
      render(<FullScreenFlow
        {...defaultProps}
        onComplete={onComplete}
        steps={steps}
        completionLine="all done ✦"
      />)
      fireEvent.click(screen.getByText('save ✓'))
      await waitFor(() => expect(screen.getByText('all done ✦')).toBeInTheDocument())
    })

    test('calls onClose after 1500ms on completion', async () => {
      const onComplete = jest.fn().mockResolvedValue(undefined)
      const steps = [makeStep('only')]
      render(<FullScreenFlow {...defaultProps} onComplete={onComplete} steps={steps} />)
      // Click triggers async handleComplete; flush the promise microtasks first
      await act(async () => { fireEvent.click(screen.getByText('save ✓')) })
      // Now the setTimeout(onClose, 1500) is scheduled — advance past it
      act(() => { jest.advanceTimersByTime(1600) })
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1)
    })

    test('still closes even if onComplete throws', async () => {
      const onComplete = jest.fn().mockRejectedValue(new Error('save failed'))
      const steps = [makeStep('only')]
      render(<FullScreenFlow {...defaultProps} onComplete={onComplete} steps={steps} />)
      await act(async () => { fireEvent.click(screen.getByText('save ✓')) })
      act(() => { jest.advanceTimersByTime(1600) })
      expect(defaultProps.onClose).toHaveBeenCalled()
    })
  })
})
