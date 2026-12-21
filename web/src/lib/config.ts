const trimSlash = (value: string) => value.replace(/\/+$/, '');

export const config = {
  apiUrl: trimSlash(process.env.NEXT_PUBLIC_API_URL || 'https://task-management-api-lm5q.onrender.com'),
  auth0Domain: process.env.NEXT_PUBLIC_AUTH0_DOMAIN || 'dev-xjfci05q1gj7ucoa.us.auth0.com',
  auth0ClientId: process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID || 'pGsZLm0SDuSopw0vpMqraw3zr04hUNVg',
  auth0Audience: process.env.NEXT_PUBLIC_AUTH0_AUDIENCE || 'https://api.task-management.com',
  githubUrl: 'https://github.com/AvishManiar21/task-management-api',
};

export const apiDocsUrl = `${config.apiUrl}/api/docs`;
