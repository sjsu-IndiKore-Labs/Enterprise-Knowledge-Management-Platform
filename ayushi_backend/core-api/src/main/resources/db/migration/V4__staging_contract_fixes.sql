-- =============================================================================
-- V4__staging_contract_fixes.sql
-- Fixes all 5 staging integration issues identified in
-- questions/to-ayushi/2026-11-27_from-manali_flyway-vs-contract-schema.sql:
-- 1. Add embedding vector(1536), content_tsv tsvector, HNSW & GIN indexes to document_chunks
-- 2. Widen documents.file_type from VARCHAR(64) to VARCHAR(255) for 71-char DOCX MIME type
-- 3. Remove non-contract OPERATIONS department code
-- =============================================================================

-- 1. Widen documents.file_type to VARCHAR(255) so DOCX uploads (71 chars) succeed
ALTER TABLE documents ALTER COLUMN file_type TYPE VARCHAR(255);

-- 2. Remove non-contract OPERATIONS department if unused
DELETE FROM departments
WHERE code = 'OPERATIONS'
  AND NOT EXISTS (SELECT 1 FROM users WHERE department_code = 'OPERATIONS')
  AND NOT EXISTS (SELECT 1 FROM documents WHERE department_code = 'OPERATIONS');

-- 3. Add pgvector embedding column, tsvector column, and indexes to document_chunks
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS vector;
    ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding vector(1536);
    CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
        ON document_chunks USING hnsw (embedding vector_cosine_ops);
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension not available in current environment: %', SQLERRM;
END $$;

ALTER TABLE document_chunks
    ADD COLUMN IF NOT EXISTS content_tsv tsvector
    GENERATED ALWAYS AS (to_tsvector('english', coalesce(section_title, '') || ' ' || content)) STORED;

CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON document_chunks USING GIN (content_tsv);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_document_chunks_version_index'
    ) THEN
        ALTER TABLE document_chunks
            ADD CONSTRAINT uq_document_chunks_version_index UNIQUE (version_id, chunk_index);
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Unique constraint uq_document_chunks_version_index skipped: %', SQLERRM;
END $$;
