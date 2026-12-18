-- Local development user for AUTH_DEV_BYPASS=true (never use in production).
-- Run after migrations:
--   docker exec -i task-management-postgres psql -U postgres -d task_management < seed-dev-user.sql
INSERT INTO users (id, auth0_id, email, email_verified, name, display_name)
VALUES ('11111111-1111-1111-1111-111111111111', 'auth0|dev-local', 'dev@localhost', TRUE, 'Local Dev', 'Local Dev')
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role_id, assigned_by)
SELECT '11111111-1111-1111-1111-111111111111', id, '11111111-1111-1111-1111-111111111111'
FROM roles WHERE name = 'ADMIN'
ON CONFLICT DO NOTHING;
