# System Design Simulator

**System design you can watch break.** Every light is a request. Turn up the traffic, watch the lines form, then fix it before the budget runs out.

### [Open The System Design Simulator](https://mannp09.github.io/system-design-simulator/)

![A web server under a tall red stack of waiting requests while retries stream in](preview.png)

An architecture diagram shows boxes and arrows. It does not show why the site went down. This one runs. Requests travel along the wires, wait in stacks you can see, time out and fall, and come back as retries that make it worse.

## What You Can Do

- **Play seven levels.** Each starts with a system that fails, and teaches one idea: utilization, load balancing, caching, replicas, load shedding, queues, redundancy.
- **Change it while it runs.** Drag a part from the tray, pull a wire to another part, open a part to tune it, or kill it.
- **Read one sentence.** The page names the bottleneck and says why: "The Database is 97% busy, so each query waits behind 14 others."
- **Find the limit.** The design on the stage is measured at 24 levels of traffic in the background, next to your last design and, for a single server, next to the formula.
- **Build your own.** The sandbox has every part. A link holds the whole design.

## How It Works

The page runs a discrete-event simulator. A priority queue holds everything that will happen, and the clock jumps from one event to the next. It knows nothing about the screen, gives the same result for the same seed, and runs more than a hundred times faster than real time.

| Idea | Where it lives |
|---|---|
| Arrivals are a Poisson process. Work times are exponential, or lognormal for steady and heavy-tailed work. | [`random.js`](src/core/random.js), [`users.js`](src/core/parts/users.js) |
| A web server holds a worker until every call behind it has answered. That is how a slow database fills the servers in front of it. | [`server.js`](src/core/parts/server.js) |
| A user who gives up does not stop the work already in line. Those tiles go dark on the stage. | [`users.js`](src/core/parts/users.js), [`stacks.js`](src/view/stacks.js) |
| Cache hits come from 200 keys with Zipf popularity in a least-recently-used memory. The hit rate is a result, not a setting. | [`stores.js`](src/core/parts/stores.js) |
| Old reads are counted by comparing versions of a key. | [`stores.js`](src/core/parts/stores.js), [`sim.js`](src/core/sim.js) |
| The sentence follows trouble to its source: a part that only waits for another part is not to blame. | [`diagnose.js`](src/core/diagnose.js) |

### Checked Against Theory

The tests compare long runs with the textbook, within 8% for mean time:

- M/M/1: time in system = S / (1 - ρ), and utilization ρ = λS
- M/M/c: mean wait and the 95th percentile, from Erlang C
- Little's law: L = λW, for every distribution of work times

### Where It Simplifies

- Capacities, times and prices are round teaching values, not measurements of any product.
- The network never loses a message and always takes half a millisecond. Lights are drawn far slower than that so you can follow them.
- Health checks take one second and failover takes 1.5 seconds. Real failover is often slower.
- A replica that takes over hands the job back as soon as the old database returns.
- Balancers, the cache and the CDN have no capacity limit.
- Latency includes requests that timed out. Requests that were refused count as errors only.

### Further Reading

- J. D. C. Little, [A Proof for the Queuing Formula: L = λW](https://doi.org/10.1287/opre.9.3.383), 1961
- M. Mitzenmacher, [The Power of Two Choices in Randomized Load Balancing](https://doi.org/10.1109/71.963420), 2001
- N. Bronson and others, [Metastable Failures in Distributed Systems](https://doi.org/10.1145/3458336.3465286), 2021
- M. Brooker, [Exponential Backoff And Jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/), 2015

## Files

| Path | Job |
|---|---|
| [`src/core/`](src/core) | The simulator, designs, goals, diagnosis and theory. No DOM, no clock. |
| [`src/core/parts/`](src/core/parts) | How each part behaves |
| [`src/content/`](src/content) | Levels with their solutions, and the sandbox |
| [`src/view/`](src/view) | The 3D stage, labels, charts and controls |
| [`src/app.js`](src/app.js), [`src/main.js`](src/main.js) | State, and the wiring between the two |
| [`test/`](test) | Tests with no dependencies |
| [`vendor/three/`](vendor/three) | three.js, unchanged except for import paths |

Plain JavaScript modules. No framework, no build step, no requests to other servers.

## Run It

```sh
git clone https://github.com/mannp09/system-design-simulator.git
cd system-design-simulator
npx serve .
```

Any static server works. Opening the file directly does not, because browsers block modules from `file://`.

```sh
npm test
```

Besides the theory, the tests check that every request ends exactly once while parts are killed, added and removed at random, that equal seeds give equal runs, that each policy does what it says, and that every level is lost with its first design and won with its stored solution inside the budget.

## License

[MIT](LICENSE) © Mann Patel. three.js is under the [MIT License](vendor/three/LICENSE). The Manrope typeface is under the [SIL Open Font License](fonts/OFL.txt).
