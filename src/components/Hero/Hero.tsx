import * as m from 'framer-motion/m'
import { profile } from '../../data/profile'
import { Marked } from '../Marked/Marked'
import { StackModel } from '../StackModel/StackModel'
import styles from './Hero.module.css'

interface HeroProps {
  reducedMotion: boolean
}

export function Hero({ reducedMotion }: HeroProps) {
  const rise = (delay: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] as const, delay },
        }

  const [lead, ...rest] = profile.summary

  return (
    <section id="about" className={styles.hero} data-animate={!reducedMotion || undefined}>
      <div className="container">
        <m.h1 className={styles.name} {...rise(0)}>
          Eason <span className={styles.surname}>Chen</span>
        </m.h1>
        <m.p className={styles.role} {...rise(0.06)}>
          {profile.role} · {profile.discipline}
        </m.p>

        <div className={styles.top}>
          <div className={styles.intro}>
            <m.p className={styles.lead} {...rise(0.14)}>
              <Marked text={lead} />
            </m.p>

            <m.aside className={styles.notes} aria-label="At a glance" {...rise(0.22)}>
              <dl>
                <div>
                  <dt>Based in</dt>
                  <dd>
                    {profile.location}
                    <br />
                    {profile.citizenship}
                  </dd>
                </div>
                <div>
                  <dt>Currently</dt>
                  <dd>Senior Frontend Developer, Acumen Online</dd>
                </div>
                <div>
                  <dt>Reach me</dt>
                  <dd>
                    <a href={`mailto:${profile.email}`}>{profile.email}</a>
                    <br />
                    <a href={profile.links.linkedin.href}>{profile.links.linkedin.label}</a>
                    <br />
                    <a href={profile.links.github.href}>{profile.links.github.label}</a>
                  </dd>
                </div>
              </dl>
            </m.aside>
          </div>

          <m.div className={styles.model} {...rise(0.1)}>
            <StackModel reducedMotion={reducedMotion} />
          </m.div>
        </div>

        <m.div className={styles.summary} {...rise(0.3)}>
          {rest.map((paragraph, i) => (
            <p key={i}>
              <Marked text={paragraph} />
            </p>
          ))}
        </m.div>
      </div>
    </section>
  )
}
