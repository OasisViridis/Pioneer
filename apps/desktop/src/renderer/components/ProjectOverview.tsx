import type { ProjectSummary } from '../../shared/contracts/catalog';

export interface ProjectOverviewProps {
  project: ProjectSummary;
}

export function ProjectOverview({
  project,
}: ProjectOverviewProps): React.JSX.Element {
  return (
    <article className="project-overview">
      <header>
        <p className="eyebrow">项目概览</p>
        <h1>{project.name}</h1>
        <p>{project.description ?? '暂无简介'}</p>
      </header>
      <dl className="metadata-list">
        <div>
          <dt>路径</dt>
          <dd className="path-text">{project.absolutePath}</dd>
        </div>
        <div>
          <dt>技术栈</dt>
          <dd>
            {project.technologies.length > 0
              ? project.technologies.join(', ')
              : '未识别'}
          </dd>
        </div>
        <div>
          <dt>Git</dt>
          <dd>{project.hasGitRepository ? '已关联仓库' : '无仓库'}</dd>
        </div>
        <div>
          <dt>最近修改</dt>
          <dd>{new Date(project.lastModifiedAt).toLocaleString()}</dd>
        </div>
      </dl>
    </article>
  );
}
