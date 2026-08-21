import { app } from './http/app.js';
import { env } from './infra/config/env.js';

app.listen(env.PORT, () => {
  console.log(`🚀 Server is listening at http://localhost:${env.PORT}`);
});
