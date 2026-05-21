'use client'
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface LoadingScreenProps {
  onDone: () => void
}

export default function LoadingScreen({ onDone }: LoadingScreenProps) {
  const [fading, setFading] = useState(false)

  useEffect(() => {
    const t1 = setTimeout(() => setFading(true), 1800)
    const t2 = setTimeout(() => onDone(), 2300)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [onDone])

  return (
    <AnimatePresence>
      {!fading && (
        <motion.div
          key="loading"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5, ease: 'easeInOut' }}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'var(--cream)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: 10,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            style={{
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
              fontSize: 44,
              color: 'var(--mauve)',
              fontWeight: 300,
              letterSpacing: '0.05em',
              lineHeight: 1,
            }}
          >
            haven<motion.span
              animate={{ scale: [0.88, 1.12, 0.88] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              style={{ fontSize: 22, verticalAlign: 'middle', display: 'inline-block', fontStyle: 'normal', marginLeft: 6 }}
            >✦</motion.span>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55, duration: 0.6, ease: 'easeOut' }}
            style={{
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 12,
              color: 'var(--soft)',
              fontWeight: 300,
              letterSpacing: '0.12em',
              textTransform: 'lowercase',
            }}
          >
            your quiet space
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
