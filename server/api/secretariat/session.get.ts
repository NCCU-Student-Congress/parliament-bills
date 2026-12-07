import { readCurrentSession } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const session = await readCurrentSession(event);

  if (!session) {
    return { authenticated: false };
  }

  return {
    authenticated: true,
    userId: session.userId,
    name: session.name,
    email: session.email,
    role: session.role,
    agencyId: session.agencyId,
    agencyName: session.agencyName,
  };
});
