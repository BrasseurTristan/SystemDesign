import { useEffect, useRef, useState } from 'react'
import { animate } from 'framer-motion'

/** Valeur numérique qui glisse en douceur vers sa cible. */
export function useAnimatedNumber(target: number, duration = 0.6): number {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const controls = animate(from.current, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        from.current = v
        setValue(v)
      },
    })
    return () => controls.stop()
  }, [target, duration])
  return value
}
