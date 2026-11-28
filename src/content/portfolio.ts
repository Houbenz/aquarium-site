/** Portfolio / CV content — facts only, unchanged from the existing site. */

export const person = {
  name: 'Hocine Benzagouta',
  title: 'Senior Software Engineer',
  location: 'Paris · Île-de-France',
  email: 'hocine.benzagouta@gmail.com',
  linkedin: 'https://www.linkedin.com/in/hocine-benzagouta-50b092171',
  pitch:
    'I design and ship resilient software across the stack—Vue 3 interfaces, Java and Spring Boot services, and cloud-native delivery on Kubernetes—always with an eye for clarity and craft.',
  about: `I'm a Senior Software Engineer based in Paris, currently at SmartKeyword. My work spans front-end product craft in Vue 3, back-end services in Java (Spring Boot), Python/Flask, and Ruby on Rails, and production operations with Kubernetes. Earlier, I built Flutter mobile apps and Laravel APIs as a freelancer, and taught Java, OOP, and Android development to university students.`,
} as const

export type CareerRole = {
  id: string
  company: string
  role: string
  period: string
  bullets: string[]
  projects?: { name: string; blurb: string }[]
}

export const career: CareerRole[] = [
  {
    id: 'sk-senior',
    company: 'SmartKeyword',
    role: 'Senior Software Engineer',
    period: 'Sep 2022 — Present · Paris',
    bullets: [
      'Lead design and development of new projects and ongoing maintenance of the company’s SaaS platform.',
      'Diagnose and resolve complex issues, improving performance and stability.',
      'Apply Kubernetes for deployment, scaling, and system optimization.',
      'Focus on front-end development with Vue 3 for responsive, maintainable UI.',
      'Contribute to back-end services mainly in Java (Spring Boot), plus Python/Flask and Ruby on Rails where needed.',
      'Enhanced Business Intelligence with a custom query language designed using ANTLR.',
    ],
  },
  {
    id: 'sk-engineer',
    company: 'SmartKeyword',
    role: 'Software Engineer',
    period: 'Feb 2022 — Jul 2022 · Paris',
    bullets: [
      'Built and maintained web application screens (Ruby on Rails, Vue.js) using back-end APIs.',
      'Followed UX best practices and developed APIs compliant with JSON:API (Ruby on Rails).',
      'Delivered via CI/CD pipelines (Git, GitHub, Docker, Kubernetes, Jenkins) in two-week agile sprints.',
    ],
  },
  {
    id: 'freelance',
    company: 'Freelance',
    role: 'Software Engineer',
    period: 'Jul 2018 — Feb 2022 · Constantine, Algeria',
    bullets: [
      'Developed Android and iOS apps with Flutter; built back-end APIs with Laravel and MySQL.',
    ],
    projects: [
      { name: 'Life Simulator', blurb: 'mobile game simulating real-world scenarios' },
      { name: 'Win Your Car', blurb: 'interactive car giveaway app' },
      { name: 'MkShop', blurb: 'e-commerce for women’s clothing' },
      { name: 'Text Capture OCR', blurb: 'optical character recognition for text extraction' },
      { name: 'USM Annaba Club Official App', blurb: 'official app for the sports club' },
    ],
  },
  {
    id: 'itm',
    company: 'ITM Studya',
    role: 'Technical Trainer',
    period: 'Sep 2020 — Sep 2021 · Constantine, Algeria',
    bullets: [
      'Delivered on-site technical training to groups of about eight university students in Java, OOP, and Android (Android SDK).',
      'Designed interactive courses covering core concepts, best practices, and hands-on application development, tailored to diverse skill levels.',
    ],
  },
]

export type Project = {
  slug: string
  name: string
  blurb: string
  stack: string[]
  context: string
}

export const projects: Project[] = [
  {
    slug: 'life-simulator',
    name: 'Life Simulator',
    blurb: 'Mobile game simulating real-world scenarios.',
    stack: ['Flutter', 'Laravel', 'MySQL'],
    context: 'Freelance · Jul 2018 — Feb 2022',
  },
  {
    slug: 'win-your-car',
    name: 'Win Your Car',
    blurb: 'Interactive car giveaway app.',
    stack: ['Flutter', 'Laravel', 'MySQL'],
    context: 'Freelance · Jul 2018 — Feb 2022',
  },
  {
    slug: 'mkshop',
    name: 'MkShop',
    blurb: 'E-commerce for women’s clothing.',
    stack: ['Flutter', 'Laravel', 'MySQL'],
    context: 'Freelance · Jul 2018 — Feb 2022',
  },
  {
    slug: 'text-capture-ocr',
    name: 'Text Capture OCR',
    blurb: 'Optical character recognition for text extraction.',
    stack: ['Flutter', 'Laravel', 'MySQL'],
    context: 'Freelance · Jul 2018 — Feb 2022',
  },
  {
    slug: 'usm-annaba',
    name: 'USM Annaba Club Official App',
    blurb: 'Official app for the sports club.',
    stack: ['Flutter', 'Laravel', 'MySQL'],
    context: 'Freelance · Jul 2018 — Feb 2022',
  },
]

export const skillGroups: { title: string; items: string[] }[] = [
  {
    title: 'Front-end & mobile',
    items: ['Vue 3', 'Flutter', 'Android SDK'],
  },
  {
    title: 'Back-end',
    items: ['Java / Spring Boot', 'Ruby on Rails', 'Python / Flask', 'Laravel', 'JSON:API', 'ANTLR'],
  },
  {
    title: 'Data & ops',
    items: ['MySQL', 'Docker', 'Kubernetes', 'CI/CD', 'Jenkins', 'Git / GitHub'],
  },
]

export const education = [
  {
    school: 'Université de Franche-Comté',
    degree: "Master's degree, Ingénierie Systèmes et Logiciels",
    dates: 'Sep 2021 — Aug 2022',
  },
  {
    school: 'Abdelhamid Mehri Constantine 2 University',
    degree: "Master's degree, Computer Software Engineering",
    dates: '2018 — 2021',
  },
  {
    school: 'Abdelhamid Mehri Constantine 2 University',
    degree: "Bachelor's degree, Computer Software Engineering",
    dates: '2016 — 2018',
  },
] as const

export function findProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug)
}
