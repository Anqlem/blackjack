import { useEffect, useState } from 'react'
import { getVariant, setSuperProperties, type Variant } from './analytics'

/** Returns the experiment variant, or null while it is still being resolved. */
export function useExperiment(flag: string): Variant | null {
  const [variant, setVariant] = useState<Variant | null>(null)
  useEffect(() => {
    let active = true
    void getVariant(flag).then((v) => {
      if (!active) return
      setVariant(v)
      setSuperProperties({ [`exp_${flag}`]: v })
    })
    return () => {
      active = false
    }
  }, [flag])
  return variant
}
