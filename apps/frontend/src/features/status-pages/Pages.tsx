import {
  Loading,
  Problem,
  useConfirm,
  notify,
  failure,
} from "../../components/Feedback";
import { Radio, Layers3 } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { Monitor } from "../../api/types";
type Page = {
  title: string;
  announcement: string;
  color: string;
  slug: string;
  published: boolean;
  components: { mid: number; label: string; group: string }[];
};
export function Pages({ monitors }: { monitors: Monitor[] }) {
  const ask = useConfirm();
  const { data, refetch, isError } = useQuery<{ config: Page; id: number }[]>({
    queryKey: ["pages"],
    queryFn: () => api("pages"),
  });
  const [id, edit] = useState(0),
    [error, warn] = useState("");
  if (!data)
    return isError ? (
      <Problem title="Unable to load status pages" retry={refetch} />
    ) : (
      <Loading />
    );
  const current = data?.find((p) => p.id === id)?.config;
  return (
    <div className="workspace account pages">
      <h1>Status pages</h1>
      {data?.map(({ config: c, id }) => (
        <article className="line" key={id}>
          <b>
            <Radio /> {c.title}
          </b>
          {c.published ? (
            <a href={"/status/" + c.slug} target="_blank" rel="noreferrer">
              /status/{c.slug}
            </a>
          ) : (
            <span className="pill">Private</span>
          )}
          <button onClick={() => edit(id)}>Edit</button>
          <button
            onClick={async () => {
              if (
                await ask(
                  "Delete page",
                  c.title +
                    " and all its subscriptions will be permanently removed.",
                )
              ) {
                try {
                  await api("pages/" + id, "DELETE");
                  edit(0);
                  await refetch();
                  notify("Page deleted");
                } catch {
                  failure("Could not delete this page.");
                }
              }
            }}
          >
            Delete
          </button>
        </article>
      ))}
      <article>
        <h2>
          <Layers3 />
          {id ? "Edit page" : "New page"}
        </h2>
        <form
          key={id}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              d = new FormData(form);
            try {
              const components = monitors
                .filter((m) => d.has("show" + m.id))
                .map((m) => ({
                  mid: m.id,
                  label: d.get("label" + m.id),
                  group: d.get("group" + m.id),
                }));
              await api("pages", "POST", {
                ...Object.fromEntries(d),
                published: d.has("published"),
                id,
                components,
              });
              notify("Status page saved");
              warn("");
              edit(0);
              form.reset();
              await refetch();
            } catch (e: any) {
              warn(e.message);
            }
          }}
        >
          <div className="pair">
            <label>
              Title
              <input
                name="title"
                placeholder="Service status"
                required
                defaultValue={current?.title}
              />
            </label>
            <label>
              Slug
              <input
                name="slug"
                required
                placeholder="my-company"
                defaultValue={current?.slug}
              />
            </label>
          </div>
          <label>
            Accent
            <input
              type="color"
              name="color"
              defaultValue={current?.color || "#08765d"}
            />
          </label>
          <label>
            Public incident or maintenance announcement
            <textarea
              name="announcement"
              maxLength={1000}
              defaultValue={current?.announcement}
            />
          </label>
          <p>
            Choose components to display. Public viewers see the labels,
            availability and recent outage times.
          </p>
          {!monitors.length && (
            <small>Create a monitor before saving a page.</small>
          )}
          {monitors.map((m) => {
            const c = current?.components.find((c) => c.mid === m.id);
            return (
              <div key={m.id} className="component">
                <label className="check">
                  <input
                    type="checkbox"
                    name={"show" + m.id}
                    defaultChecked={!!c}
                  />
                  {m.settings?.name || m.url}
                </label>
                <div className="pair">
                  <input
                    aria-label={
                      "Public label for " + (m.settings?.name || m.url)
                    }
                    name={"label" + m.id}
                    defaultValue={c?.label}
                    placeholder="Public label"
                  />
                  <input
                    aria-label={"Group for " + (m.settings?.name || m.url)}
                    name={"group" + m.id}
                    defaultValue={c?.group}
                    placeholder="Group"
                  />
                </div>
              </div>
            );
          })}
          <label className="check">
            <input
              name="published"
              type="checkbox"
              defaultChecked={!!current?.published}
            />
            Publish for anyone with the link
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={!monitors.length}>
            Save page
          </button>
          {!!id && (
            <button type="button" onClick={() => edit(0)}>
              Cancel
            </button>
          )}
        </form>
      </article>
    </div>
  );
}
