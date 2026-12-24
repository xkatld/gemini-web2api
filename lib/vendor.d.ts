declare module "*/vendor/gemini-web/index.mjs" {
  export function createPlugin(input: any): any
  export function loginTimeout(cdpURL?: string, value?: string): number
  const provider: (input?: any) => Promise<any>
  export default provider
}
