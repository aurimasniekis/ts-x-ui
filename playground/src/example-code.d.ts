declare module 'virtual:example-code' {
  const code: Record<string, import('./code').CodePart[]>
  export default code
}
