import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

type Shared = {
  id: string;
  label: string;
  error?: string | undefined;
  help?: string | undefined;
};

function describedBy(id: string, error?: string, help?: string) {
  const ids = [help && `${id}-help`, error && `${id}-error`].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

function Messages({ id, error, help }: Omit<Shared, "label">) {
  return (
    <>
      {help && (
        <p className="field-help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </>
  );
}

export function TextField({
  id,
  label,
  error,
  help,
  ...input
}: Shared & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, help)}
        {...input}
      />
      <Messages id={id} error={error} help={help} />
    </div>
  );
}

export function TextAreaField({
  id,
  label,
  error,
  help,
  ...input
}: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, help)}
        {...input}
      />
      <Messages id={id} error={error} help={help} />
    </div>
  );
}

export function SelectField({
  id,
  label,
  error,
  help,
  children,
  ...input
}: Shared & SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, help)}
        {...input}
      >
        {children}
      </select>
      <Messages id={id} error={error} help={help} />
    </div>
  );
}
