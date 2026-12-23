const { JWT_SECRET, API_URL: api = "" } = process.env;
export const key = process.env.PRIVATE_KEY;
export const redis = process.env["redis.host"];
// process.env.legacyToken
