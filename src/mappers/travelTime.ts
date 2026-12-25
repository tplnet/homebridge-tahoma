/**
 * Position of a motor without feedback, worked out from the time it has been running. Only arithmetic, no timers:
 * the position is asked for whenever it is needed, also in the middle of a movement.
 */
export class TravelTime {
    private from = 0;
    private to = 0;
    private startedAt = 0;
    private moving = false;

    /**
     * @param fullTravel time (ms) from closed to open
     * @param startDelay time (ms) until the motor actually moves
     */
    constructor(private readonly fullTravel: number, private readonly startDelay: number) { }

    /** The motor starts at `from` and is meant to reach `to`; returns the time (ms) until it is there */
    start(from: number, to: number, now = Date.now()): number {
        this.from = from;
        this.to = to;
        this.startedAt = now;
        this.moving = true;
        return this.startDelay + Math.abs(to - from) * this.fullTravel / 100;
    }

    get target() {
        return this.to;
    }

    get isMoving() {
        return this.moving;
    }

    /** Position now, undefined if the motor is not moving */
    position(now = Date.now()): number | undefined {
        if (!this.moving) {
            return undefined;
        }
        const travelled = Math.max(0, now - this.startedAt - this.startDelay) * 100 / this.fullTravel;
        const distance = Math.min(travelled, Math.abs(this.to - this.from));
        return this.from + Math.sign(this.to - this.from) * distance;
    }

    stop() {
        this.moving = false;
    }
}
