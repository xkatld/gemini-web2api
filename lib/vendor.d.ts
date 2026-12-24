declare module "*/vendor/gemini-web/index.mjs" {
  export function createPlugin(input: any): any
  export function loginTimeout(cdpURL?: string, value?: string): number
  export function withAuthuser(fetchImpl: any, authuser: number): any
  const provider: (input?: any) => Promise<any>
  export default provider
}
declare module "*/vendor/gemini-web/gemini.mjs" {
  export class Session {
    cookies: Record<string, string>
    constructor(options?: any)
    page(signal?: AbortSignal): Promise<any>
  }
  export function safeFetch(input: any, init?: any, nativeFetch?: any): Promise<Response>
}
