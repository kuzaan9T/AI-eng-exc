// keeps track of cost and how long each step takes
export class Tracker {
  constructor(label) {
    this.label = label;
    this.steps = [];
    this.start = Date.now();
  }

  async track(step, fn) {
    const start = Date.now();
    console.log(`  [${this.label}] ${step}...`);
    try {
      const out = await fn();
      this.steps.push({
        step,
        model: out.model,
        fallback: out.fallback || false,
        ms: Date.now() - start,
        cost: out.cost || 0,
        ok: true,
      });
      return out.result;
    } catch (err) {
      this.steps.push({ step, model: null, ms: Date.now() - start, cost: 0, ok: false, error: err.message });
      throw err;
    }
  }

  // same as track but returns null instead of crashing, for optional steps
  async tryTrack(step, fn) {
    try {
      return await this.track(step, fn);
    } catch {
      return null;
    }
  }

  get totalCost() {
    return this.steps.reduce((sum, s) => sum + s.cost, 0);
  }

  get totalSeconds() {
    return (Date.now() - this.start) / 1000;
  }
}
