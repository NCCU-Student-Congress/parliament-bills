import { defineEventHandler, toWebRequest } from 'h3';
import { useAuth } from '../../utils/betterAuth';

export default defineEventHandler((event) => useAuth(event).handler(toWebRequest(event)));
