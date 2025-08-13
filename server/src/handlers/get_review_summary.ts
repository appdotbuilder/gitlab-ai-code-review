import { db } from '../db';
import { 
  codeReviewSessionsTable, 
  mergeRequestsTable, 
  reviewFindingsTable, 
  documentationEntriesTable 
} from '../db/schema';
import { type ReviewSummary } from '../schema';
import { eq, count, sql } from 'drizzle-orm';

export async function getReviewSummary(sessionId: number): Promise<ReviewSummary> {
  try {
    // 1. Fetch review session with merge request details
    const sessionResults = await db.select()
      .from(codeReviewSessionsTable)
      .innerJoin(
        mergeRequestsTable, 
        eq(codeReviewSessionsTable.merge_request_id, mergeRequestsTable.id)
      )
      .where(eq(codeReviewSessionsTable.id, sessionId))
      .execute();

    if (sessionResults.length === 0) {
      throw new Error(`Review session with id ${sessionId} not found`);
    }

    const sessionData = sessionResults[0];
    const session = sessionData.code_review_sessions;
    const mergeRequest = sessionData.merge_requests;

    // 2. Count total findings
    const totalFindingsResult = await db.select({ count: count() })
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.review_session_id, sessionId))
      .execute();

    const totalFindings = totalFindingsResult[0]?.count || 0;

    // 3. Count findings by type
    const findingsByTypeResult = await db.select({
      type: reviewFindingsTable.type,
      count: count()
    })
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.review_session_id, sessionId))
      .groupBy(reviewFindingsTable.type)
      .execute();

    const findingsByType: Record<string, number> = {};
    findingsByTypeResult.forEach(result => {
      findingsByType[result.type] = result.count;
    });

    // 4. Count findings by severity
    const findingsBySeverityResult = await db.select({
      severity: reviewFindingsTable.severity,
      count: count()
    })
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.review_session_id, sessionId))
      .groupBy(reviewFindingsTable.severity)
      .execute();

    const findingsBySeverity: Record<string, number> = {};
    findingsBySeverityResult.forEach(result => {
      findingsBySeverity[result.severity] = result.count;
    });

    // 5. Count documentation entries
    const documentationEntriesResult = await db.select({ count: count() })
      .from(documentationEntriesTable)
      .where(eq(documentationEntriesTable.review_session_id, sessionId))
      .execute();

    const documentationEntries = documentationEntriesResult[0]?.count || 0;

    // 6. Return comprehensive summary object
    return {
      session_id: sessionId,
      merge_request: {
        id: mergeRequest.id,
        project_id: mergeRequest.project_id,
        gitlab_mr_id: mergeRequest.gitlab_mr_id,
        gitlab_mr_iid: mergeRequest.gitlab_mr_iid,
        title: mergeRequest.title,
        description: mergeRequest.description,
        source_branch: mergeRequest.source_branch,
        target_branch: mergeRequest.target_branch,
        author_name: mergeRequest.author_name,
        author_username: mergeRequest.author_username,
        web_url: mergeRequest.web_url,
        created_at: mergeRequest.created_at,
        updated_at: mergeRequest.updated_at
      },
      total_findings: totalFindings,
      findings_by_type: findingsByType,
      findings_by_severity: findingsBySeverity,
      documentation_entries: documentationEntries,
      status: session.status,
      completed_at: session.completed_at
    };
  } catch (error) {
    console.error('Get review summary failed:', error);
    throw error;
  }
}