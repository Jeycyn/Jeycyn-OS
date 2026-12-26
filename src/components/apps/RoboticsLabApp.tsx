import React, { useEffect, useMemo, useState } from 'react';
import { CircuitBoard, Cpu, Wrench } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { ProjectHardwareComponent } from '../../cms/schema';
import { useSystem } from '../../os/SystemContext';
import { AppIconGlyph } from '../os/AppIconGlyph';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { ProjectCard } from './shared/ProjectCard';
import { ProjectDocumentationView } from './shared/ProjectDocumentationView';

type RoboticsView = 'prototypes' | 'embedded' | 'hardware';

export const RoboticsLabApp: React.FC = () => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp } = useSystem();
  const [activeView, setActiveView] = useState<RoboticsView>('prototypes');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const specialty = repository.getSpecialtyByAppId('robotics-lab');
  const roboticsProjects = repository.getProjects({ appId: 'robotics-lab' });

  const pendingIntent = getIntentForApp('robotics-lab');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.projectId) {
      setSelectedProjectId(pendingIntent.projectId);
    }
    clearIntentForApp('robotics-lab');
  }, [pendingIntent, clearIntentForApp]);

  const embeddedProjects = useMemo(() => {
    return roboticsProjects.filter(
      (p) =>
        p.category === 'Arduino & Firmware' ||
        p.technologies.some((t) =>
          /arduino|esp32|stm32|c\+\+|firmware|rtos|embedded|i2c|spi|uart|ros/i.test(t)
        )
    );
  }, [roboticsProjects]);

  const hardwareInventory = useMemo(() => {
    const rows: Array<{
      projectId: string;
      projectTitle: string;
      component: ProjectHardwareComponent;
    }> = [];
    for (const project of roboticsProjects) {
      const doc = repository.getProjectDocumentation(project.id);
      if (doc?.hardwareComponents) {
        for (const component of doc.hardwareComponents) {
          rows.push({ projectId: project.id, projectTitle: project.title, component });
        }
      }
    }
    return rows;
  }, [roboticsProjects, repository]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading Robotics Lab…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Robotics Lab records could not be retrieved.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const selectedProject = selectedProjectId
    ? roboticsProjects.find((p) => p.id === selectedProjectId) ?? null
    : null;

  if (selectedProject) {
    return (
      <ProjectDocumentationView
        project={selectedProject}
        backLabel="Back to Robotics Lab"
        onBack={() => setSelectedProjectId(null)}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-white/75">
      {/* Robotics Workbench Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white/60 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100/90 overflow-x-auto">
          {(
            [
              { id: 'prototypes', label: 'Prototypes & Builds', icon: Wrench },
              { id: 'embedded', label: 'Embedded & Arduino', icon: Cpu },
              { id: 'hardware', label: 'Hardware Stack', icon: CircuitBoard },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeView === tab.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="font-mono-tabular text-xs text-slate-500 hidden sm:inline">
          robotics_lab · {roboticsProjects.length} prototypes
        </span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        <div className="max-w-3xl space-y-6">
          <header className="flex items-start gap-4 pb-5 border-b border-slate-200/80">
            <AppIconGlyph appId="robotics-lab" size="md" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A] tracking-tight">
                {specialty?.title ?? 'Robotics Lab'}
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">{specialty?.summary}</p>
            </div>
          </header>

          {activeView === 'prototypes' && (
            <>
              {roboticsProjects.length === 0 ? (
                <ContentEmptyState
                  title="Robotics Lab — Awaiting Hardware Prototypes"
                  description="Autonomous robot builds, actuator tests, schematics, and physical computing documentation assigned to Robotics Lab will render here once published."
                  collectionKey="projects"
                  schemaFields={[
                    'title',
                    'category',
                    'technologies',
                    'hardwareComponents',
                    'galleryAssetIds',
                  ]}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {roboticsProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle={specialty?.title}
                      coverAsset={
                        project.coverAssetId
                          ? repository.getMediaAsset(project.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {activeView === 'embedded' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(specialty?.focusAreas ?? []).map((area) => (
                  <div
                    key={area}
                    className="p-3 rounded-xl border border-slate-200/90 bg-white text-xs font-medium text-[#0F172A]"
                  >
                    {area}
                  </div>
                ))}
              </div>

              {embeddedProjects.length === 0 ? (
                <ContentEmptyState
                  title="Embedded & Arduino Firmware — Awaiting Records"
                  description="Arduino sketches, microcontroller firmware architectures, sensor-fusion loops, and serial telemetry projects will render here once published."
                  collectionKey="projects"
                  schemaFields={['category: Arduino & Firmware', 'codeHighlights', 'implementation']}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {embeddedProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      specialtyTitle="Embedded / Arduino"
                      coverAsset={
                        project.coverAssetId
                          ? repository.getMediaAsset(project.coverAssetId)
                          : undefined
                      }
                      onSelect={setSelectedProjectId}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeView === 'hardware' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Hardware Components &amp; Subsystems Matrix
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aggregated from{' '}
                  <span className="font-mono-tabular">project_documentation.hardwareComponents</span>
                </p>
              </div>

              {hardwareInventory.length === 0 ? (
                <ContentEmptyState
                  title="Hardware Bill of Materials — Awaiting Component Specs"
                  description="Microcontrollers, motor drivers, LiDAR/IMU sensors, and power modules documented inside robotics prototypes will automatically tabulate here."
                  collectionKey="project_documentation"
                  schemaFields={['hardwareComponents[].name', 'specification', 'role']}
                />
              ) : (
                <div className="border border-slate-200/90 rounded-xl overflow-hidden bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Component</th>
                        <th className="py-2.5 px-4 font-semibold">Specification</th>
                        <th className="py-2.5 px-4 font-semibold hidden sm:table-cell">Build</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {hardwareInventory.map(({ projectId, projectTitle, component }) => (
                        <tr key={`${projectId}-${component.id}`}>
                          <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                            {component.name}
                          </td>
                          <td className="py-2.5 px-4 font-mono-tabular text-slate-600">
                            {component.specification}
                          </td>
                          <td className="py-2.5 px-4 hidden sm:table-cell">
                            <button
                              type="button"
                              onClick={() => setSelectedProjectId(projectId)}
                              className="text-[#2563EB] hover:underline"
                            >
                              {projectTitle}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
