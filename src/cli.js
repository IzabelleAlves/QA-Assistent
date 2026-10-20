import { readFile } from 'node:fs/promises';
import { JiraClient, normalizeIssue } from './jira.js';

try {
  const [command, ...args] = process.argv.slice(2);
  let result;
  if (command === 'demo') {
    const issue = JSON.parse(await readFile(new URL('../examples/story.json', import.meta.url), 'utf8'));
    result = { mode: 'fictício — sem conexão e sem geração por IA', issue: normalizeIssue(issue, 'https://exemplo.atlassian.net', 'customfield_10001') };
  } else if (command === 'issue' || command === 'search') {
    const client = new JiraClient({ baseUrl: process.env.JIRA_BASE_URL, email: process.env.JIRA_EMAIL, token: process.env.JIRA_API_TOKEN, acceptanceField: process.env.JIRA_ACCEPTANCE_FIELD, cloudId: process.env.JIRA_CLOUD_ID });
    result = command === 'issue' ? await client.getIssue(args[0] ?? '') : await client.search(args.join(' '));
  } else {
    throw new Error('Uso: npm run demo | npm run jira -- issue QA-123 | npm run jira -- search "project = QA ORDER BY updated DESC"');
  }
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
