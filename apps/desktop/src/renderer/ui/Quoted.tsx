export const Quoted = ({ children }: { children: string }) =>
  children.split('*').map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))
