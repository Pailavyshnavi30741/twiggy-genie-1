import { db } from "./db.ts";
import { createApp } from "./app.ts";
import { sign } from "./auth.ts";

sign("startup-check"); // fail early without a JWT secret
const { app, services } = createApp(db());
const step = Number(process.env.SIMULATOR_STEP_MS ?? 30000);
setInterval(() => services.advance(step).catch((e) => console.error(e.message)), Math.min(step, 5000));
const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`API on port ${port}`));
