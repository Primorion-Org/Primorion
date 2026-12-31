/** The worker of the drawings: it only passes the orders on. */
import { reel, type Order } from "./reel.ts";

const take = reel(id => postMessage(id));
addEventListener("message", (e: MessageEvent<Order>) => take(e.data));
