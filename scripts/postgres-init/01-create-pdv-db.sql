-- Executado APENAS na primeira inicialização do volume do Postgres.
-- O PDV tem banco próprio (ADR-001): o CRM nunca acessa as tabelas do PDV.
SELECT 'CREATE DATABASE pdv' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'pdv')\gexec
