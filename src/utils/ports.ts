export class PortAllocator {
  private readonly assigned = new Map<string, number>();
  private nextPort: number;

  constructor(startPort: number) {
    this.nextPort = startPort;
  }

  allocate(key: string): number {
    const current = this.assigned.get(key);

    if (current !== undefined) {
      return current;
    }

    const port = this.nextPort;
    this.assigned.set(key, port);
    this.nextPort += 1;
    return port;
  }
}
