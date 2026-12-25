export function FormField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  error = '',
  placeholder = '',
  required = false,
  autoComplete = 'off',
  options = null,
  disabled = false,
}) {
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">
        {label}
        {required ? ' *' : ''}
      </label>
      {options ? (
        <select
          id={id}
          name={id}
          className={`form-control ${error ? 'is-invalid' : ''}`}
          value={value}
          onChange={onChange}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          name={id}
          type={type}
          className={`form-control ${error ? 'is-invalid' : ''}`}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      )}
      {error ? (
        <span className="field-error is-visible" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
