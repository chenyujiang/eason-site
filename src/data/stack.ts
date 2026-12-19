/** Layers of the hero stack model, top to bottom. Facts come from the resume summary and skills. */
export interface StackLayer {
  id: 'frontend' | 'api' | 'services' | 'data' | 'cloud'
  name: string
  tech: string
}

export const stack: StackLayer[] = [
  { id: 'frontend', name: 'Frontend', tech: 'React · TypeScript' },
  { id: 'api', name: 'API', tech: 'REST · GraphQL' },
  { id: 'services', name: 'Services', tech: 'Node.js · PHP' },
  { id: 'data', name: 'Data', tech: 'MSSQL · MySQL' },
  { id: 'cloud', name: 'Cloud', tech: 'Azure · AWS' },
]
