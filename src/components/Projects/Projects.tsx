import * as m from 'framer-motion/m'
import { projects } from '../../data/projects'
import { Section } from '../Section/Section'
import { useTilt } from '../../hooks/useTilt'
import styles from './Projects.module.css'

interface ProjectsProps {
  reducedMotion: boolean
}

export function Projects({ reducedMotion }: ProjectsProps) {
  const tilt = useTilt(reducedMotion)

  return (
    <Section
      id="projects"
      title="Projects"
      intro="Built by directing AI coding agents, each one spec-first: the factory and agent skills plugin from work, and apps built in my own time."
    >
      <ul className={styles.grid}>
        {projects.map((project, i) => (
          <m.li
            key={project.id}
            className={styles.card}
            {...tilt}
            initial={reducedMotion ? undefined : { opacity: 0, y: 24, rotateX: 60 }}
            whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
            style={{ transformOrigin: '50% 100%' }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: i * 0.08 }}
          >
            <span className={styles.when}>{project.when}</span>
            <h3 className={styles.name}>{project.name}</h3>
            <p className={styles.summary}>{project.summary}</p>
            <ul className={styles.highlights} aria-label="Highlights">
              {project.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
            <p className={styles.stack}>
              {project.stack.split(' · ').map((tech, j, all) => (
                // Keep each separator on the end of the previous item so a wrap never starts with one
                <span key={tech} className={styles.tech}>
                  {j < all.length - 1 ? `${tech} ·` : tech}
                </span>
              ))}
            </p>
            <p className={styles.links}>
              {project.links.map((link) => (
                <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.label}
                  <span className="visually-hidden"> for {project.name} (opens in a new tab)</span>
                </a>
              ))}
            </p>
          </m.li>
        ))}
      </ul>
    </Section>
  )
}
