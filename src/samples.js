export const SAMPLES = [
  {
    id: 'tech-spec',
    filename: 'rag_architecture_spec.md',
    title: 'RAG Pipeline & Chunking Architecture Specification',
    category: 'Technical Spec',
    description: 'Production retrieval-augmented generation system specification covering ingestion, chunking, hybrid indexing, and evaluation.',
    content: `# Retrieval-Augmented Generation Architecture Specification

## 1. System Overview and Design Goals

This specification defines the end-to-end architecture for the enterprise Retrieval-Augmented Generation (RAG) platform. The system ingests heterogeneous technical documentation, normalizes raw content into deterministic text representations, segments documents into retrieval-ready chunks, and serves low-latency grounded context to downstream language models.

Primary engineering objectives for this release include:

- **Deterministic Ingestion**: Identical source documents and configuration parameters must produce byte-identical chunk boundaries and stable chunk identifiers across all worker nodes.
- **Sub-200ms Retrieval Latency**: End-to-end query embedding, vector search, lexical scoring, and cross-encoder reranking must complete within a 200ms p95 budget.
- **Zero Context Orphanage**: Structural headings, table captions, and list introductions must remain attached to their child spans so retrieved passages remain self-contained.
- **Full Provenance Tracking**: Every retrieved chunk must retain exact character offsets relative to its canonical source document to support inline citations and auditability.

### 1.1 Scope and Non-Goals

This document covers the ingestion pipeline, chunking engine, embedding worker pool, hybrid index schema, and query orchestrator. Model fine-tuning workflows, frontend chat rendering, and billing metering are maintained in separate service specifications.

## 2. Document Ingestion and Normalization

Incoming documents arrive from object storage webhooks, scheduled repository crawls, and direct API uploads. Supported input formats include Markdown, plain text, HTML, and structured JSON payloads.

### 2.1 Canonical Text Extraction

Before segmentation, each document passes through a deterministic normalization stage:

1. Decode input bytes as UTF-8 and strip any leading byte-order mark.
2. Normalize line endings to LF (\`\\n\`) and collapse runs of more than three consecutive blank lines into two blank lines.
3. Preserve Markdown ATX headings (\`#\`, \`##\`, \`###\`), fenced code blocks, and list markers so downstream structural splitters can detect hierarchy.
4. Strip non-printable control characters while retaining tabs inside code blocks.
5. Compute a SHA-256 content digest over the normalized UTF-8 buffer to serve as the immutable document version key.

### 2.2 Metadata Envelope

Each normalized document is wrapped in a metadata envelope containing \`doc_id\`, \`version_hash\`, \`source_uri\`, \`mime_type\`, \`ingested_at\`, and \`access_acl\`. Access control lists are propagated down to every derived chunk record so permission filtering occurs inside the index query rather than as a post-retrieval filter.

## 3. Segmentation and Chunking Strategy

Chunk quality is the single highest-leverage determinant of retrieval precision. Chunks that are too large dilute embedding vectors across unrelated topics, while chunks that are too small sever the causal or syntactic context needed for accurate synthesis.

### 3.1 Supported Splitting Engines

The ingestion workers expose four configurable segmentation engines:

- **Recursive Character**: Traverses a prioritized separator hierarchy (\`\\n\\n\`, \`\\n\`, \`. \`, \` \`) to keep paragraphs and sentences intact before falling back to character boundaries.
- **Fixed-Size Token**: Slices text into uniform windows measured in estimated tokens or raw characters, ideal for predictable batch sizing and baseline benchmarking.
- **Markdown Header**: Parses \`#\`, \`##\`, and \`###\` headings into a breadcrumb stack and prepends the active section path to every child chunk.
- **Semantic Sentence**: Segments at sentence boundaries (\`.\`, \`!\`, \`?\`) and packs complete sentences up to the target budget without mid-sentence truncation.

### 3.2 Overlap and Boundary Continuity

To prevent facts from being lost when a concept spans a chunk boundary, workers apply a configurable sliding overlap between adjacent chunks. Overlap is strictly clamped below the target chunk size (\`overlap < chunkSize\`) to guarantee forward progress and prevent infinite segmentation loops.

Recommended baseline parameters by corpus type:

- **API Reference & Technical Specs**: Recursive Character or Markdown Header, 384 tokens, 48-token overlap.
- **Policy & Compliance Manuals**: Semantic Sentence, 256 tokens, 32-token overlap.
- **Dense Research Literature**: Recursive Character, 512 tokens, 64-token overlap.

### 3.3 Offset Accounting

Every emitted chunk records \`startOffset\` and \`endOffset\` as zero-based character indices into the canonical normalized document. When overlap is enabled, \`overlapChars\` and \`overlapTokens\` quantify the exact prefix shared with the preceding chunk, enabling downstream deduplication when adjacent chunks are retrieved together.

## 4. Embedding and Hybrid Indexing

Once segmented, chunks are dispatched in batches of 64 to the embedding worker pool. Each chunk is embedded using a 1024-dimensional dense representation alongside a sparse lexical representation.

### 4.1 Dual-Index Architecture

Pure dense vector retrieval excels at paraphrase matching and conceptual similarity, but frequently underperforms on exact identifiers such as error codes, SKU numbers, function names, and RFC references. To address this, every chunk is indexed into two complementary structures:

1. **HNSW Dense Vector Index**: Configured with \`M = 24\` and \`efConstruction = 200\` using cosine similarity on L2-normalized embeddings.
2. **BM25 Inverted Lexical Index**: Tokenized with case-folding and identifier-preserving splits (preserving camelCase and snake_case tokens alongside whole identifiers).

### 4.2 Index Partitioning and Compaction

Indices are partitioned by tenant namespace and rotated weekly for high-churn corpora. Background compaction merges small segments once tombstone ratios exceed 15 percent, ensuring predictable memory utilization and stable HNSW graph traversal times.

## 5. Query Orchestration and Reranking

At query time, the orchestrator validates caller permissions, expands the user query if conversational context is present, and executes parallel retrieval against both indices.

### 5.1 Reciprocal Rank Fusion

Candidate sets from the dense index (top 50) and the lexical index (top 50) are merged using Reciprocal Rank Fusion (RRF) with constant \`k = 60\`. RRF avoids brittle score-normalization assumptions across cosine similarity and unbounded BM25 scores.

### 5.2 Cross-Encoder Reranking

The top 30 fused candidates are passed to a cross-encoder reranker that scores each \`(query, chunk)\` pair jointly. Only the top 6 to 8 chunks exceeding the minimum relevance threshold are forwarded to the generation prompt, ordered by document provenance or descending relevance score depending on the prompt template.

### 5.3 Neighbor Window Expansion

When a high-scoring chunk has \`overlapChars > 0\` or belongs to a multi-chunk Markdown section, the orchestrator may optionally stitch the immediately adjacent chunk when sufficient context budget remains. Stitching uses \`startOffset\` and \`endOffset\` to merge overlapping regions cleanly without duplicating shared sentences.

## 6. Observability, Evaluation, and SLAs

Continuous evaluation runs nightly against a curated golden dataset of 1,200 question-answer pairs spanning all supported document categories.

### 6.1 Core Retrieval Metrics

- **Recall@10**: Fraction of queries where the ground-truth evidence span appears within the top 10 retrieved chunks. Target: >= 0.92.
- **MRR@10 (Mean Reciprocal Rank)**: Measures how early the first relevant chunk appears in the ranked list. Target: >= 0.78.
- **Context Precision**: Ratio of retrieved tokens that contribute directly to the ground-truth answer versus irrelevant filler. Target: >= 0.70.
- **Citation Faithfulness**: Automated NLI verification ensuring every claim in the generated answer is entailed by the cited chunk offsets. Target: >= 0.96.

### 6.2 Alerting and Rollback

Any deployment that degrades Recall@10 by more than 1.5 percentage points or increases p95 retrieval latency above 200ms triggers an automated canary rollback. Chunking parameter changes are versioned alongside index snapshots so A/B experiments can be compared reproducibly without re-ingesting the raw corpus from scratch.
`,
  },
  {
    id: 'policy-legal',
    filename: 'ai_data_policy.md',
    title: 'Enterprise AI Data Governance & Privacy Policy',
    category: 'Policy & Legal',
    description: 'Corporate governance policy governing data ingestion, PII redaction, retention schedules, vendor sub-processors, and incident response.',
    content: `# Enterprise AI Data Governance and Privacy Policy

## 1. Purpose and Applicability

This Enterprise AI Data Governance and Privacy Policy establishes mandatory controls for the collection, ingestion, indexing, processing, retention, and deletion of data across all internal and customer-facing artificial intelligence systems operated by the Company.

This policy applies to all full-time employees, contractors, third-party vendors, and automated service accounts that interact with training pipelines, retrieval indices, prompt logs, or model inference endpoints.

### 1.1 Regulatory Alignment

The controls defined herein are designed to maintain continuous compliance with applicable data protection frameworks, including:

- General Data Protection Regulation (GDPR) Articles 5, 6, 17, 28, and 32.
- California Consumer Privacy Act and California Privacy Rights Act (CCPA/CPRA).
- SOC 2 Type II Trust Services Criteria for Security, Confidentiality, and Privacy.
- ISO/IEC 27001 and ISO/IEC 27701 privacy information management standards.

## 2. Data Classification and Handling Tiers

All datasets entering an AI processing workflow must be assigned one of four classification tiers prior to ingestion. Unclassified data is prohibited from entering vector indices or model prompts.

### 2.1 Classification Definitions

1. **Public (Tier 0)**: Information explicitly approved for external publication, including public documentation, marketing copy, and open-source repositories.
2. **Internal (Tier 1)**: Non-public operational materials such as internal runbooks, architectural designs, and non-sensitive engineering metrics.
3. **Confidential (Tier 2)**: Proprietary source code, financial forecasts, customer contracts, and non-public business strategy documents.
4. **Restricted (Tier 3)**: Personally Identifiable Information (PII), Protected Health Information (PHI), payment card data, authentication credentials, and encryption keys.

### 2.2 Ingestion Prohibitions

Restricted (Tier 3) data must never be indexed into shared or multi-tenant retrieval stores. Credentials, API tokens, private keys, and raw payment card numbers must be stripped at the ingestion gateway using deterministic pattern matching and secret-scanning filters before chunking occurs.

## 3. Data Minimization and PII Redaction

Systems must process only the minimum data necessary to fulfill the documented business purpose. Where personal data appears in unstructured support tickets, transcripts, or uploaded documents, automated redaction must execute prior to embedding generation.

### 3.1 Mandatory Redaction Pipeline

Before any user-contributed document is segmented or stored in an index:

- Direct identifiers (full names, email addresses, phone numbers, government identification numbers, and physical street addresses) must be replaced with typed placeholders such as \`[REDACTED_EMAIL]\` or \`[REDACTED_PHONE]\`.
- Quasi-identifiers (exact dates of birth, IP addresses, and device serial numbers) must be masked or generalized unless explicitly required for an approved fraud-prevention workflow.
- Redaction mappings, if retained for authorized re-identification, must be stored in an encrypted vault separated from the retrieval index and governed by dual-control access.

## 4. Model Training and Sub-Processor Restrictions

Customer data and Confidential (Tier 2) internal data must not be used to train or fine-tune foundation models shared across unrelated tenants unless explicit, written opt-in consent has been executed by an authorized representative.

### 4.1 Third-Party Inference Providers

When invoking external model APIs or managed embedding services, engineering teams must verify that:

1. A signed Data Processing Addendum (DPA) with Standard Contractual Clauses (where applicable) is in effect.
2. Zero-data-retention (ZDR) agreements are enabled at the API tier so prompts and completions are not logged for vendor model improvement.
3. All payloads are transmitted exclusively over TLS 1.3 with mutual authentication or pinned certificate validation.
4. Sub-processor regions match the tenant data residency commitments specified in the governing Master Services Agreement.

## 5. Access Control and Audit Logging

Access to retrieval indices, prompt telemetry, and evaluation datasets follows the principle of least privilege and Role-Based Access Control (RBAC).

### 5.1 Authorization Enforcement

- Every query executed against a retrieval index must carry a cryptographically verified tenant and user identity token.
- Document-level Access Control Lists (ACLs) must be evaluated inside the index query layer prior to returning candidate chunks to the language model context window.
- Administrative access to production vector databases requires hardware-backed multi-factor authentication (MFA), time-bound just-in-time elevation, and peer approval.

### 5.2 Immutable Audit Trails

All ingestion events, permission changes, export actions, and data deletion requests must emit structured audit logs containing actor identity, timestamp in UTC, resource identifier, and action outcome. Audit logs must be shipped to an append-only WORM (Write-Once-Read-Many) store and retained for a minimum of seven years.

## 6. Data Retention and Right to Erasure

Data must not be retained longer than necessary for its stated purpose. Automated lifecycle policies enforce expiration across all storage layers.

### 6.1 Standard Retention Windows

- **Raw Uploaded Documents**: Retained for the duration of active workspace membership, or purged within 30 days of workspace termination.
- **Derived Chunks and Vector Embeddings**: Purged synchronously or within 24 hours of source document deletion.
- **Inference Prompt and Completion Logs**: Retained for a maximum of 30 days for abuse monitoring and debugging unless a shorter ZDR window applies.
- **Anonymized Telemetry Metrics**: Aggregate latency, token counts, and error rates containing zero user content may be retained for 24 months for capacity planning.

### 6.2 Erasure Verification

Upon receipt of a verified Data Subject Access Request (DSAR) for erasure under GDPR Article 17 or CCPA, the Privacy Engineering team must execute deletion across primary databases, vector indices, search caches, and backup queues within 30 calendar days. Automated verification jobs must confirm that zero chunks referencing the target \`doc_id\` or subject identifier remain queryable.

## 7. Security Incident Response

Any suspected unauthorized disclosure of Confidential or Restricted data, prompt-injection breach resulting in cross-tenant data leakage, or misconfigured index ACL constitutes a Security Incident.

### 7.1 Escalation Timeline

1. **Detection to Triage (Within 1 Hour)**: On-call engineering isolates affected endpoints, revokes compromised credentials, and notifies the Security Operations Center (SOC).
2. **Containment and Forensics (Within 4 Hours)**: Preserve volatile logs, snapshot affected index configurations, and determine the exact scope of exposed records.
3. **Legal and Regulatory Notification (Within 72 Hours)**: Where personal data breach thresholds are met, the Data Protection Officer (DPO) coordinates notifications to supervisory authorities and affected customers in accordance with statutory deadlines.

## 8. Policy Exceptions and Annual Review

Requests for temporary exceptions to any control in this policy must be submitted in writing to the Information Security Governance Committee with compensating controls and an expiration date not exceeding 90 days. This policy is reviewed annually by Legal, Information Security, and AI Platform Engineering, and updated whenever material changes occur in system architecture or applicable law.
`,
  },
  {
    id: 'research-paper',
    filename: 'hybrid_retrieval_study.md',
    title: 'Empirical Evaluation of Chunking Granularity in Hybrid Retrieval',
    category: 'Research Paper',
    description: 'Experimental study analyzing how chunk size, overlap ratio, and structural boundaries affect Recall@10, MRR, and faithfulness across 4 corpora.',
    content: `# Empirical Evaluation of Chunking Granularity in Hybrid Retrieval

## Abstract

Chunking strategy is a foundational yet frequently under-studied hyperparameter in Retrieval-Augmented Generation (RAG) pipelines. While embedding models and rerankers receive substantial benchmark attention, the segmentation boundary policy often dictates whether relevant evidence is retrievable at all. In this study, we systematically evaluate four segmentation engines—Fixed-Size Token, Recursive Character, Semantic Sentence, and Markdown Header—across four domain corpora totaling 14,800 documents and 2,400 human-verified question-answer pairs. Our results demonstrate that structure-aware segmentation paired with modest sliding overlap (12–15% of chunk budget) improves Recall@10 by up to 11.4 percentage points over naive fixed-window slicing while reducing downstream token consumption by 18%.

## 1. Introduction

Modern retrieval pipelines typically project document passages into dense vector spaces using transformer encoders with fixed context limits. Because long-form technical manuals, legal agreements, and scientific manuscripts routinely exceed these limits, documents must be partitioned into smaller units prior to indexing.

This partitioning introduces a fundamental trade-off:

- **Fine-grained chunks (64–128 tokens)** concentrate semantic representation on a single claim or definition, improving vector alignment for targeted factoid queries, but frequently strip surrounding qualifiers, preconditions, or section headers.
- **Coarse-grained chunks (512–1024 tokens)** preserve broader discourse context, but suffer from topic dilution where multiple unrelated concepts compete within a single pooled embedding vector.

### 1.1 Research Questions

We structure our investigation around three empirical questions:

1. How do different boundary policies (fixed, recursive, sentence, and heading-aware) affect retrieval recall across heterogeneous document structures?
2. What is the marginal utility of chunk overlap, and at what threshold do diminishing returns and index bloat outweigh boundary recovery?
3. How sensitive are dense-only versus hybrid (dense + BM25) retrievers to mid-sentence and mid-identifier truncation?

## 2. Experimental Setup and Corpora

To avoid overfitting findings to a single domain, we constructed an evaluation suite spanning four distinct text distributions.

### 2.1 Evaluation Datasets

- **TechSpec-4K**: 4,200 Markdown engineering specifications containing nested headings, parameter lists, and inline code identifiers.
- **LegalClause-3K**: 3,100 commercial contracts and compliance policies characterized by long multi-clause sentences and numbered cross-references.
- **ArXivCS-5K**: 5,000 computer science preprints converted to clean Markdown with abstract, methodology, and experimental result sections.
- **SupportKB-2.5K**: 2,500 customer troubleshooting articles mixing short procedural steps with error code tables.

### 2.2 Retrieval and Evaluation Harness

All experiments use a unified indexing and scoring pipeline to isolate segmentation effects:

1. Documents are normalized to canonical UTF-8 Markdown with LF line endings.
2. Each segmentation engine is evaluated at target chunk sizes of \`128\`, \`256\`, \`512\`, and \`1024\` estimated tokens, with overlap ratios of \`0%\`, \`10%\`, \`20%\`, and \`30%\`.
3. Chunks are indexed using a 1024-dimensional dense encoder paired with a standard BM25 lexical index (\`k1 = 1.2\`, \`b = 0.75\`).
4. Dense and lexical rankings are fused via Reciprocal Rank Fusion (\`k = 60\`) without cross-encoder reranking in the base ablation, and with a cross-encoder reranker in the end-to-end comparison.

## 3. Quantitative Results

Across all four corpora, segmentation strategy produced statistically significant differences in both Recall@10 and Mean Reciprocal Rank (MRR@10).

### 3.1 Impact of Splitting Engine

At the 256-token budget with 12.5% overlap (32 tokens):

- **Fixed-Size Token** achieved a macro-average Recall@10 of \`0.812\` and MRR@10 of \`0.641\`. Inspection of failure cases revealed that 34% of missed queries occurred when a key entity and its predicate were split across a rigid token boundary.
- **Semantic Sentence** improved macro-average Recall@10 to \`0.874\` (+6.2 points), with the largest gains observed on LegalClause-3K where preserving full conditional clauses prevented semantic inversion.
- **Recursive Character** reached \`0.896\` Recall@10 by respecting paragraph breaks before falling back to sentence and word boundaries.
- **Markdown Header** achieved the highest Recall@10 on TechSpec-4K (\`0.926\`) and ArXivCS-5K (\`0.918\`) by prepending the active \`# / ## / ###\` heading hierarchy to each child chunk, eliminating ambiguous pronoun and section references.

### 3.2 Effect of Chunk Overlap

We observed a clear concave utility curve as overlap increased from 0% to 30%:

- Moving from \`0%\` to \`10%\` overlap recovered 68% of boundary-split failures across all engines, increasing macro-average Recall@10 by +4.1 points.
- Increasing overlap from \`10%\` to \`20%\` yielded a smaller +1.1 point gain while increasing total indexed tokens by 22%.
- Pushing overlap to \`30%\` produced negligible recall improvement (+0.2 points) while degrading Context Precision by -5.4 points due to redundant near-duplicate chunks crowding the top-10 candidate window.

### 3.3 Dense-Only vs. Hybrid Sensitivity

Dense-only retrieval suffered a 9.3% relative drop in Recall@10 when fixed-window slicing split camelCase or snake_case identifiers in TechSpec-4K and SupportKB-2.5K. Hybrid retrieval mitigated roughly half of this degradation through BM25 exact token matching, yet still benefitted substantially from recursive and header-aware boundaries that kept identifiers intact.

## 4. Qualitative Error Analysis

We manually audited 200 failure cases where the ground-truth answer existed in the corpus but was absent from the top-10 retrieved chunks.

### 4.1 Dominant Failure Modes

1. **Orphaned Context Headers (38% of failures)**: Under Fixed-Size and Sentence splitters, a bulleted list of system limits frequently appeared in a separate chunk from the heading specifying which component the limits applied to.
2. **Anaphoric Reference Loss (27% of failures)**: Chunks beginning with phrases such as "This control applies to..." or "In the preceding table..." lacked the antecedent noun phrase, causing weak query-chunk similarity.
3. **Oversized Monolithic Paragraphs (19% of failures)**: Dense 700-token paragraphs without sub-breaks forced recursive splitters to fall back to single-line or sentence splits, losing paragraph-level framing.
4. **Excessive Overlap Crowding (16% of failures)**: At 30% overlap, two adjacent chunks from the same section occupied ranks 1 and 2, displacing a complementary evidence chunk from another section out of the top-k budget.

## 5. Practical Recommendations

Based on these empirical observations, we propose three actionable guidelines for production RAG engineering teams:

- **Default to Structure-Aware Splitters**: Use Markdown Header segmentation whenever documents contain reliable heading hierarchies, and Recursive Character segmentation for general unstructured prose.
- **Target 256–384 Tokens with 10–15% Overlap**: This operating point maximizes the trade-off between embedding specificity, boundary continuity, and index storage efficiency.
- **Instrument Offset and Overlap Telemetry**: Track average chunk size, overlap ratio, and processing latency continuously; sudden spikes in overlap ratio or variance often signal malformed upstream document extraction.

## 6. Conclusion

Chunking is not a neutral preprocessing step—it directly shapes the semantic geometry of the retrieval index. By aligning chunk boundaries with natural document structure, attaching hierarchical headings to child passages, and bounding overlap to 10–15%, teams can achieve substantial gains in retrieval recall and answer faithfulness without increasing model size or inference latency.
`,
  },
];
