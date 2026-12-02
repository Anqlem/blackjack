import { useEffect, useState } from 'react'
import { setSuperProperties } from './analytics'
import { assignVariant, type Variant } from './experiment'

export function useExperiment(flag: string): Variant {
  const [variant] = useState(() => assignVariant(flag))
  useEffect(() => {
    // PostHog attributes experiment results by this property on the exposure event ($pageview)
    setSuperProperties({ [`$feature/${flag}`]: variant })
  }, [flag, variant])
  return variant
}
