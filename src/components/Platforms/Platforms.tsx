import * as m from 'framer-motion/m'
import { platforms } from '../../data/platforms'
import { Section } from '../Section/Section'
import { useTilt } from '../../hooks/useTilt'
import styles from './Platforms.module.css'

interface PlatformsProps {
  reducedMotion: boolean
}

export function Platforms({ reducedMotion }: PlatformsProps) {
  const tilt = useTilt(reducedMotion)

  return (
    <Section
      id="platforms"
      title="Three platforms, each built from the ground up"
      intro="Not themes or plugins on someone else’s system — whole platforms, from the data model to the storefront."
    >
      <ol className={styles.track}>
        {platforms.map((platform, i) => (
          <m.li
            key={platform.id}
            className={styles.card}
            {...tilt}
            initial={reducedMotion ? undefined : { opacity: 0, y: 24, rotateX: 60 }}
            whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
            style={{ transformOrigin: '50% 100%' }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: i * 0.08 }}
          >
            <div className={styles.cardHead}>
              <span className={styles.when}>{platform.when}</span>
              {platform.status && <span className={styles.status}>{platform.status}</span>}
            </div>
            <h3 className={styles.name}>{platform.name}</h3>
            <p className={styles.context}>{platform.context}</p>
            <ul className={styles.modules} aria-label="Modules">
              {platform.modules.map((module) => (
                <li key={module}>{module}</li>
              ))}
            </ul>
            <p className={styles.stack}>{platform.stack}</p>
          </m.li>
        ))}
      </ol>
    </Section>
  )
}
