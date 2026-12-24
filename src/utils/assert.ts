export function assert<T>(val: T | undefined | null, name: string, logMessage: boolean = false): asserts val is T {
  if (!val) {
    if (logMessage) {
      console.error(`Assertion failed: ${name} is undefined or null`);
    }
    throw new Error(`Assertion failed: ${name} is undefined or null`);
  }
}
