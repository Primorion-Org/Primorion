-- The format of dbflux.db as the DBFlux 0.13.1 creates it, empty: the schema, the names of its migrations and its one row of settings.
-- Made by running `dbflux mcp` once in an empty home. Only for the tests.
CREATE TABLE sys_migrations (
                name TEXT PRIMARY KEY,
                applied_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE cfg_general_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    theme TEXT NOT NULL DEFAULT 'dark',
    restore_session_on_startup INTEGER NOT NULL DEFAULT 1,
    reopen_last_connections INTEGER NOT NULL DEFAULT 0,
    default_focus_on_startup TEXT NOT NULL DEFAULT 'sidebar',
    max_history_entries INTEGER NOT NULL DEFAULT 1000,
    auto_save_interval_ms INTEGER NOT NULL DEFAULT 2000,
    default_refresh_policy TEXT NOT NULL DEFAULT 'manual',
    default_refresh_interval_secs INTEGER NOT NULL DEFAULT 5,
    max_concurrent_background_tasks INTEGER NOT NULL DEFAULT 8,
    auto_refresh_pause_on_error INTEGER NOT NULL DEFAULT 1,
    auto_refresh_only_if_visible INTEGER NOT NULL DEFAULT 0,
    confirm_dangerous_queries INTEGER NOT NULL DEFAULT 1,
    dangerous_requires_where INTEGER NOT NULL DEFAULT 1,
    dangerous_requires_preview INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, style TEXT NOT NULL DEFAULT 'default', schema_snapshot_retention INTEGER NOT NULL DEFAULT 10, object_preview_size_limit_mib INTEGER NOT NULL DEFAULT 10, language TEXT NOT NULL DEFAULT '', key_value_size_limit_mib INTEGER NOT NULL DEFAULT 10, vim_mode INTEGER NOT NULL DEFAULT 0, editor_row_limit INTEGER NOT NULL DEFAULT 10000 CHECK (editor_row_limit >= 1), vim_leader TEXT NOT NULL DEFAULT 'space', ui_font_family TEXT, ui_font_size REAL NOT NULL DEFAULT 13.0, editor_font_family TEXT, editor_font_size REAL NOT NULL DEFAULT 13.0, grid_font_family TEXT, grid_font_size REAL NOT NULL DEFAULT 12.5, toast_auto_dismiss_secs INTEGER NOT NULL DEFAULT 8, table_alias_completion INTEGER NOT NULL DEFAULT 1, table_alias_use_as INTEGER NOT NULL DEFAULT 0, grid_fk_labels INTEGER NOT NULL DEFAULT 0, scrollbar_visibility TEXT NOT NULL DEFAULT 'while_scrolling', workspace_inspector_width_px REAL, accent_dark TEXT, accent_light TEXT, mcp_approval_notifications INTEGER NOT NULL DEFAULT 1, reduce_motion INTEGER NOT NULL DEFAULT 0, key_hints_enabled INTEGER NOT NULL DEFAULT 1, key_hints_style TEXT NOT NULL DEFAULT 'island', key_hints_delay_ms INTEGER NOT NULL DEFAULT 200, key_hints_order TEXT NOT NULL DEFAULT 'keymap', key_hints_scope TEXT NOT NULL DEFAULT 'leader_only');
CREATE TABLE cfg_governance_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mcp_enabled_by_default INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE cfg_trusted_clients (
    id TEXT PRIMARY KEY,
    governance_id INTEGER NOT NULL DEFAULT 1,
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    issuer TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (governance_id) REFERENCES cfg_governance_settings(id) ON DELETE CASCADE
);
CREATE TABLE cfg_policy_roles (
    id TEXT PRIMARY KEY,
    governance_id INTEGER NOT NULL DEFAULT 1,
    role_id TEXT NOT NULL,
    FOREIGN KEY (governance_id) REFERENCES cfg_governance_settings(id) ON DELETE CASCADE
);
CREATE TABLE cfg_tool_policies (
    id TEXT PRIMARY KEY,
    governance_id INTEGER NOT NULL DEFAULT 1,
    policy_id TEXT NOT NULL,
    FOREIGN KEY (governance_id) REFERENCES cfg_governance_settings(id) ON DELETE CASCADE
);
CREATE TABLE cfg_tool_policy_allowed_tools (
    id TEXT PRIMARY KEY,
    tool_policy_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    FOREIGN KEY (tool_policy_id) REFERENCES cfg_tool_policies(id) ON DELETE CASCADE,
    UNIQUE(tool_policy_id, tool_name)
);
CREATE TABLE cfg_tool_policy_allowed_classes (
    id TEXT PRIMARY KEY,
    tool_policy_id TEXT NOT NULL,
    class_name TEXT NOT NULL,
    FOREIGN KEY (tool_policy_id) REFERENCES cfg_tool_policies(id) ON DELETE CASCADE,
    UNIQUE(tool_policy_id, class_name)
);
CREATE TABLE cfg_driver_overrides (
    driver_key TEXT PRIMARY KEY,
    refresh_policy TEXT,
    refresh_interval_secs INTEGER,
    confirm_dangerous INTEGER,
    requires_where INTEGER,
    requires_preview INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE cfg_driver_setting_values (
    id TEXT PRIMARY KEY,
    driver_key TEXT NOT NULL,
    setting_key TEXT NOT NULL,
    setting_value TEXT,
    FOREIGN KEY (driver_key) REFERENCES cfg_driver_overrides(driver_key) ON DELETE CASCADE
);
CREATE TABLE cfg_auth_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, dangling_origin TEXT);
CREATE TABLE cfg_auth_profile_fields (
    id TEXT PRIMARY KEY,
    auth_profile_id TEXT NOT NULL,
    field_key TEXT NOT NULL,
    value_text TEXT,
    value_bool INTEGER,
    value_number REAL,
    value_secret_ref TEXT,
    value_kind TEXT NOT NULL,
    FOREIGN KEY (auth_profile_id) REFERENCES cfg_auth_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_proxy_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    auth_kind TEXT NOT NULL DEFAULT 'none',
    no_proxy TEXT,
    enabled INTEGER DEFAULT 1,
    save_secret INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, ca_certificate_path TEXT);
CREATE TABLE cfg_proxy_auth (
    proxy_profile_id TEXT PRIMARY KEY,
    username TEXT,
    domain TEXT,
    password_secret_ref TEXT,
    FOREIGN KEY (proxy_profile_id) REFERENCES cfg_proxy_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_ssh_tunnel_profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL DEFAULT 22,
    user TEXT NOT NULL,
    auth_method TEXT NOT NULL DEFAULT 'password',
    key_path TEXT,
    passphrase_secret_ref TEXT,
    password_secret_ref TEXT,
    save_secret INTEGER DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, ssh_config_host TEXT);
CREATE TABLE cfg_ssh_tunnel_auth (
    ssh_tunnel_profile_id TEXT PRIMARY KEY,
    key_path TEXT,
    password_secret_ref TEXT,
    passphrase_secret_ref TEXT,
    FOREIGN KEY (ssh_tunnel_profile_id) REFERENCES cfg_ssh_tunnel_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_configs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    config_key TEXT NOT NULL,
    config_value TEXT,
    config_value_kind TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_settings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    setting_key TEXT NOT NULL,
    setting_value TEXT,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_value_refs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    ref_key TEXT NOT NULL,
    ref_kind TEXT NOT NULL,
    ref_value TEXT NOT NULL,
    ref_provider TEXT,
    ref_json_key TEXT,
    literal_value TEXT,
    env_key TEXT,
    secret_locator TEXT,
    param_name TEXT,
    auth_field TEXT,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_driver_configs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL UNIQUE,
    config_key TEXT NOT NULL,
    -- Relational DB common fields
    use_uri INTEGER NOT NULL DEFAULT 0,
    uri TEXT,
    host TEXT,
    port INTEGER,
    user TEXT,
    database_name TEXT,
    ssl_mode TEXT NOT NULL DEFAULT 'prefer',
    ssl_ca TEXT,
    ssl_cert TEXT,
    ssl_key TEXT,
    password_secret_ref TEXT,
    connect_timeout_secs INTEGER,
    -- SSH tunnel inline config
    ssh_tunnel_host TEXT,
    ssh_tunnel_port INTEGER,
    ssh_tunnel_user TEXT,
    ssh_tunnel_auth_method TEXT NOT NULL DEFAULT 'private_key',
    ssh_tunnel_key_path TEXT,
    ssh_tunnel_passphrase_secret_ref TEXT,
    ssh_tunnel_password_secret_ref TEXT,
    -- SQLite-specific
    sqlite_path TEXT,
    sqlite_connection_id TEXT,
    -- MongoDB-specific
    mongo_auth_database TEXT,
    -- Redis-specific
    redis_tls INTEGER NOT NULL DEFAULT 0,
    redis_database INTEGER,
    -- DynamoDB-specific
    dynamo_region TEXT,
    dynamo_profile TEXT,
    dynamo_endpoint TEXT,
    dynamo_table TEXT,
    -- External config
    external_kind TEXT,
    external_values_json TEXT, mssql_instance TEXT, mssql_trust_server_certificate INTEGER NOT NULL DEFAULT 1, s3_access_key_id TEXT, s3_path_style INTEGER NOT NULL DEFAULT 0, redis_topology TEXT, redis_sentinel_master_name TEXT, redis_additional_nodes TEXT, ssh_config_host TEXT,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_hooks (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    hook_kind TEXT NOT NULL,
    command TEXT,
    script_language TEXT,
    script_source_type TEXT,
    script_content TEXT,
    script_path TEXT,
    lua_source_type TEXT,
    lua_content TEXT,
    lua_path TEXT,
    lua_log INTEGER DEFAULT 1,
    lua_env_read INTEGER DEFAULT 1,
    lua_conn_metadata INTEGER DEFAULT 1,
    lua_process_run INTEGER DEFAULT 0,
    cwd TEXT,
    inherit_env INTEGER DEFAULT 1,
    timeout_ms INTEGER,
    execution_mode TEXT NOT NULL DEFAULT 'blocking',
    ready_signal TEXT,
    on_failure TEXT NOT NULL DEFAULT 'disconnect', env_denylist_json TEXT NOT NULL DEFAULT '[]', script_interpreter TEXT NULL,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_hook_args (
    id TEXT PRIMARY KEY,
    hook_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    value TEXT NOT NULL,
    FOREIGN KEY (hook_id) REFERENCES cfg_connection_profile_hooks(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_hook_envs (
    id TEXT PRIMARY KEY,
    hook_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    FOREIGN KEY (hook_id) REFERENCES cfg_connection_profile_hooks(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_governance (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    governance_key TEXT NOT NULL,
    governance_value TEXT,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_governance_bindings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_gov_binding_roles (
    id TEXT PRIMARY KEY,
    binding_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    FOREIGN KEY (binding_id) REFERENCES cfg_connection_profile_governance_bindings(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_gov_binding_policies (
    id TEXT PRIMARY KEY,
    binding_id TEXT NOT NULL,
    policy_id TEXT NOT NULL,
    FOREIGN KEY (binding_id) REFERENCES cfg_connection_profile_governance_bindings(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_profile_access_params (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    param_key TEXT NOT NULL,
    param_value TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE,
    UNIQUE(profile_id, param_key)
);
CREATE TABLE cfg_hook_definitions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    execution_mode TEXT NOT NULL DEFAULT 'Command',
    script_ref TEXT,
    cwd TEXT,
    inherit_env INTEGER DEFAULT 1,
    timeout_ms INTEGER,
    ready_signal TEXT,
    on_failure TEXT NOT NULL DEFAULT 'Warn',
    enabled INTEGER DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, env_denylist_json TEXT NOT NULL DEFAULT '[]', kind_json TEXT NULL);
CREATE TABLE cfg_hook_commands (
    id TEXT PRIMARY KEY,
    hook_id TEXT NOT NULL UNIQUE,
    command TEXT NOT NULL,
    working_directory TEXT,
    timeout_ms INTEGER,
    ready_signal TEXT,
    FOREIGN KEY (hook_id) REFERENCES cfg_hook_definitions(id) ON DELETE CASCADE
);
CREATE TABLE cfg_hook_environment (
    id TEXT PRIMARY KEY,
    hook_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    FOREIGN KEY (hook_id) REFERENCES cfg_hook_definitions(id) ON DELETE CASCADE
);
CREATE TABLE cfg_hook_bindings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    hook_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (hook_id) REFERENCES cfg_hook_definitions(id) ON DELETE CASCADE
);
CREATE TABLE cfg_services (
    socket_id TEXT PRIMARY KEY,
    enabled INTEGER DEFAULT 1,
    command TEXT,
    startup_timeout_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, service_kind TEXT NOT NULL DEFAULT 'driver', api_family TEXT, api_major INTEGER, api_minor INTEGER);
CREATE TABLE cfg_service_args (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    value TEXT NOT NULL,
    FOREIGN KEY (service_id) REFERENCES cfg_services(socket_id) ON DELETE CASCADE
);
CREATE TABLE cfg_service_env (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    FOREIGN KEY (service_id) REFERENCES cfg_services(socket_id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_folders (
    id TEXT PRIMARY KEY,
    parent_id TEXT,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (parent_id) REFERENCES cfg_connection_folders(id) ON DELETE CASCADE
);
CREATE TABLE cfg_connection_folder_items (
    id TEXT PRIMARY KEY,
    folder_id TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (folder_id) REFERENCES cfg_connection_folders(id) ON DELETE CASCADE,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE,
    UNIQUE(folder_id, profile_id)
);
CREATE TABLE st_ui_state (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE st_recent_items (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    profile_id TEXT,
    path TEXT,
    title TEXT,
    accessed_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL
);
CREATE TABLE st_query_history (
    id TEXT PRIMARY KEY,
    connection_profile_id TEXT,
    driver_id TEXT,
    database_name TEXT,
    query_text TEXT NOT NULL,
    query_kind TEXT NOT NULL DEFAULT 'select',
    executed_at TEXT NOT NULL DEFAULT (datetime('now')),
    duration_ms INTEGER,
    succeeded INTEGER NOT NULL DEFAULT 1,
    error_summary TEXT,
    row_count INTEGER,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (connection_profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL
);
CREATE TABLE st_saved_query_folders (
    id TEXT PRIMARY KEY,
    parent_id TEXT,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (parent_id) REFERENCES st_saved_query_folders(id) ON DELETE CASCADE
);
CREATE TABLE st_saved_queries (
    id TEXT PRIMARY KEY,
    folder_id TEXT,
    name TEXT NOT NULL,
    sql TEXT NOT NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    connection_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (folder_id) REFERENCES st_saved_query_folders(id) ON DELETE SET NULL,
    FOREIGN KEY (connection_id) REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL
);
CREATE TABLE st_sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'workspace',
    active_index INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_opened_at TEXT NOT NULL DEFAULT (datetime('now')),
    is_last_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE st_session_tabs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    tab_kind TEXT NOT NULL,
    title TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    scratch_file_path TEXT,
    shadow_file_path TEXT,
    language TEXT NOT NULL DEFAULT 'sql',
    file_path TEXT,
    exec_ctx_connection_id TEXT,
    exec_ctx_database TEXT,
    exec_ctx_schema TEXT,
    exec_ctx_container TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')), exec_ctx_json TEXT,
    FOREIGN KEY (session_id) REFERENCES st_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (exec_ctx_connection_id) REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL
);
CREATE TABLE st_schema_cache (
    id TEXT PRIMARY KEY,
    cache_key TEXT NOT NULL,
    driver_id TEXT NOT NULL,
    connection_fingerprint TEXT NOT NULL,
    resource_kind TEXT NOT NULL,
    resource_name TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE st_event_log (
    id TEXT PRIMARY KEY,
    event_kind TEXT NOT NULL,
    description TEXT NOT NULL,
    target_kind TEXT,
    target_id TEXT,
    details_json TEXT,
    actor_id TEXT,
    tool_id TEXT,
    decision TEXT,
    duration_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE aud_audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT NOT NULL,
    tool_id TEXT NOT NULL,
    decision TEXT NOT NULL,
    reason TEXT,
    profile_id TEXT,
    classification TEXT,
    duration_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at_epoch_ms INTEGER NOT NULL,
    level TEXT,
    category TEXT,
    action TEXT,
    outcome TEXT,
    actor_type TEXT,
    source_id TEXT,
    summary TEXT,
    connection_id TEXT,
    database_name TEXT,
    driver_id TEXT,
    object_type TEXT,
    object_id TEXT,
    details_json TEXT,
    error_code TEXT,
    error_message TEXT,
    session_id TEXT,
    correlation_id TEXT, chain_seq INTEGER, prev_hash TEXT, row_hash TEXT,
    FOREIGN KEY (profile_id) REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL
);
CREATE TABLE aud_audit_chain_anchor (
             id INTEGER PRIMARY KEY CHECK (id = 1),
             anchor_seq INTEGER NOT NULL,
             anchor_hash TEXT NOT NULL,
             updated_at_epoch_ms INTEGER NOT NULL
         );
CREATE TABLE aud_audit_chain_backfill (
             id INTEGER PRIMARY KEY CHECK (id = 1),
             through_id INTEGER NOT NULL,
             cursor_id INTEGER NOT NULL
         );
CREATE TABLE aud_audit_event_entities (
    id TEXT PRIMARY KEY,
    audit_event_id INTEGER NOT NULL,
    entity_type TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    entity_id TEXT,
    FOREIGN KEY (audit_event_id) REFERENCES aud_audit_events(id) ON DELETE CASCADE
);
CREATE TABLE aud_audit_event_attributes (
    id TEXT PRIMARY KEY,
    audit_event_id INTEGER NOT NULL,
    attr_key TEXT NOT NULL,
    attr_value TEXT,
    attr_value_number REAL,
    attr_value_bool INTEGER,
    attr_value_kind TEXT NOT NULL,
    FOREIGN KEY (audit_event_id) REFERENCES aud_audit_events(id) ON DELETE CASCADE
);
CREATE TABLE cfg_audit_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                enabled INTEGER NOT NULL DEFAULT 1,
                retention_days INTEGER NOT NULL DEFAULT 30,
                capture_user_actions INTEGER NOT NULL DEFAULT 1,
                capture_system_events INTEGER NOT NULL DEFAULT 1,
                capture_query_text INTEGER NOT NULL DEFAULT 0,
                capture_hook_output_metadata INTEGER NOT NULL DEFAULT 1,
                redact_sensitive_values INTEGER NOT NULL DEFAULT 1,
                max_detail_bytes INTEGER NOT NULL DEFAULT 65536,
                purge_on_startup INTEGER NOT NULL DEFAULT 0,
                background_purge_interval_minutes INTEGER NOT NULL DEFAULT 360,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            , log_capture_min_level TEXT NOT NULL DEFAULT 'info');
CREATE TABLE aud_saved_filters (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                -- Filter fields stored as JSON for flexibility
                filter_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE sys_app_meta (
                key   TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE "cfg_connection_profiles" (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                driver_id TEXT,
                description TEXT,
                kind TEXT,
                save_password INTEGER NOT NULL DEFAULT 0,
                access_kind TEXT,
                access_provider TEXT,
                favorite INTEGER DEFAULT 0,
                color TEXT,
                icon TEXT,
                auth_profile_id TEXT,
                proxy_profile_id TEXT,
                ssh_tunnel_profile_id TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now')), environment TEXT, navigator_view TEXT NOT NULL DEFAULT 'advanced', show_all_databases INTEGER NOT NULL DEFAULT 1, read_only INTEGER NOT NULL DEFAULT 0, custom_environment_id TEXT, environment_rule_override TEXT,
                FOREIGN KEY (proxy_profile_id) REFERENCES cfg_proxy_profiles(id) ON DELETE SET NULL,
                FOREIGN KEY (ssh_tunnel_profile_id) REFERENCES cfg_ssh_tunnel_profiles(id) ON DELETE SET NULL
            );
CREATE TABLE viz_saved_chart_series (
    chart_id      TEXT    NOT NULL
        REFERENCES viz_saved_charts(id) ON DELETE CASCADE,
    series_index  INTEGER NOT NULL CHECK (series_index >= 0),
    column_index  INTEGER NOT NULL CHECK (column_index >= 0),
    label         TEXT    NOT NULL,
    color_slot    INTEGER NOT NULL CHECK (color_slot BETWEEN 0 AND 255),

    PRIMARY KEY (chart_id, series_index)
);
CREATE TABLE viz_saved_chart_binding_y (
    chart_id      TEXT    NOT NULL
        REFERENCES viz_saved_charts(id) ON DELETE CASCADE,
    slot_index    INTEGER NOT NULL CHECK (slot_index >= 0),
    column_index  INTEGER NOT NULL CHECK (column_index >= 0),

    PRIMARY KEY (chart_id, slot_index)
);
CREATE TABLE viz_dashboards (
    id                                    TEXT    PRIMARY KEY,
    name                                  TEXT    NOT NULL,
    description                           TEXT,
    profile_id                            TEXT
        REFERENCES cfg_connection_profiles(id) ON DELETE SET NULL,
    shared_time_range_preset              TEXT
        CHECK (shared_time_range_preset IS NULL OR shared_time_range_preset IN
            ('last_15_min', 'last_hour', 'last_6_hours', 'last_24_hours', 'last_7_days')),
    shared_refresh_policy_kind            TEXT    NOT NULL DEFAULT 'off'
        CHECK (shared_refresh_policy_kind IN ('off', 'interval', 'on_open')),
    shared_refresh_policy_interval_secs   INTEGER
        CHECK (shared_refresh_policy_kind != 'interval' OR shared_refresh_policy_interval_secs IS NOT NULL),
    grid_columns                          INTEGER NOT NULL DEFAULT 2
        CHECK (grid_columns BETWEEN 1 AND 12),
    created_at                            INTEGER NOT NULL,
    updated_at                            INTEGER NOT NULL
);
CREATE TABLE viz_saved_chart_source_metric_series (
    chart_id        TEXT    NOT NULL
        REFERENCES viz_saved_charts(id) ON DELETE CASCADE,
    series_index    INTEGER NOT NULL CHECK (series_index >= 0),
    namespace       TEXT    NOT NULL,
    metric_name     TEXT    NOT NULL,
    period_seconds  INTEGER NOT NULL CHECK (period_seconds > 0),
    statistic       TEXT    NOT NULL,
    region          TEXT,
    label           TEXT,

    PRIMARY KEY (chart_id, series_index)
);
CREATE TABLE "viz_saved_chart_source_metric_dimensions" (
    chart_id      TEXT    NOT NULL,
    series_index  INTEGER NOT NULL CHECK (series_index >= 0),
    dim_index     INTEGER NOT NULL CHECK (dim_index >= 0),
    dim_key       TEXT    NOT NULL,
    dim_value     TEXT    NOT NULL,

    PRIMARY KEY (chart_id, series_index, dim_index),
    FOREIGN KEY (chart_id, series_index)
        REFERENCES viz_saved_chart_source_metric_series (chart_id, series_index)
        ON DELETE CASCADE
);
CREATE TABLE "viz_saved_charts" (
    id                                TEXT    PRIMARY KEY,
    name                              TEXT    NOT NULL,
    profile_id                        TEXT    NOT NULL
        REFERENCES cfg_connection_profiles(id) ON DELETE CASCADE,
    created_at                        INTEGER NOT NULL,
    updated_at                        INTEGER NOT NULL,

    chart_kind                        TEXT    NOT NULL
        CHECK (chart_kind IN ('line', 'bar', 'scatter', 'area', 'stacked_bar', 'pie', 'number')),
    legend_visible                    INTEGER NOT NULL DEFAULT 0
        CHECK (legend_visible IN (0, 1)),
    decimation_threshold              INTEGER NOT NULL DEFAULT 10000,
    track_source_indices              INTEGER NOT NULL DEFAULT 0
        CHECK (track_source_indices IN (0, 1)),
    y_scale                           TEXT    NOT NULL DEFAULT 'linear'
        CHECK (y_scale IN ('linear', 'log')),

    x_axis_column_index               INTEGER NOT NULL CHECK (x_axis_column_index >= 0),
    x_axis_label                      TEXT    NOT NULL,
    x_axis_kind                       TEXT    NOT NULL CHECK (x_axis_kind IN ('time', 'numeric')),
    x_axis_unit                       TEXT,

    binding_x                         INTEGER NOT NULL CHECK (binding_x >= 0),
    binding_group_by                  INTEGER
        CHECK (binding_group_by IS NULL OR binding_group_by >= 0),
    binding_filter                    TEXT,
    binding_aggregation               TEXT    NOT NULL DEFAULT 'none'
        CHECK (binding_aggregation IN ('none', 'sum', 'avg', 'min', 'max')),

    source_kind                       TEXT    NOT NULL
        CHECK (source_kind IN ('query', 'collection', 'metric')),
    source_query                      TEXT
        CHECK (source_kind != 'query' OR source_query IS NOT NULL),
    source_collection_database        TEXT
        CHECK (source_kind != 'collection' OR source_collection_database IS NOT NULL),
    source_collection_name            TEXT
        CHECK (source_kind != 'collection' OR source_collection_name IS NOT NULL),
    source_time_window_start_ms       INTEGER,
    source_time_window_end_ms         INTEGER,
    source_time_window_language       TEXT,

    time_range_preset                 TEXT
        CHECK (time_range_preset IS NULL OR time_range_preset IN
            ('last_15_min', 'last_hour', 'last_6_hours', 'last_24_hours', 'last_7_days')),
    refresh_policy_kind               TEXT    NOT NULL DEFAULT 'off'
        CHECK (refresh_policy_kind IN ('off', 'interval', 'on_open')),
    refresh_policy_interval_secs      INTEGER
        CHECK (refresh_policy_kind != 'interval' OR refresh_policy_interval_secs IS NOT NULL)
);
CREATE TABLE viz_saved_chart_source_instance_metric (
    chart_id  TEXT PRIMARY KEY
        REFERENCES viz_saved_charts(id) ON DELETE CASCADE,
    metric_id TEXT NOT NULL
);
CREATE TABLE "viz_dashboard_panels" (
    dashboard_id        TEXT    NOT NULL
        REFERENCES viz_dashboards(id) ON DELETE CASCADE,
    panel_index         INTEGER NOT NULL CHECK (panel_index >= 0),
    panel_kind          TEXT    NOT NULL DEFAULT 'chart'
        CHECK (panel_kind IN ('chart', 'divider', 'inspector')),
    saved_chart_id      TEXT    NOT NULL,
    divider_markdown    TEXT,
    inspector_metric_id TEXT,
    title_override      TEXT,
    grid_row            INTEGER NOT NULL CHECK (grid_row >= 0),
    grid_column         INTEGER NOT NULL CHECK (grid_column >= 0),
    grid_width          INTEGER NOT NULL CHECK (grid_width >= 1),
    grid_height         INTEGER NOT NULL CHECK (grid_height >= 1),

    PRIMARY KEY (dashboard_id, panel_index),

    CHECK (
        (panel_kind = 'chart'     AND saved_chart_id != ''  AND divider_markdown IS NULL AND inspector_metric_id IS NULL) OR
        (panel_kind = 'divider'   AND saved_chart_id = ''   AND divider_markdown IS NOT NULL AND inspector_metric_id IS NULL) OR
        (panel_kind = 'inspector' AND saved_chart_id = ''   AND divider_markdown IS NULL AND inspector_metric_id IS NOT NULL)
    )
);
CREATE TABLE qry_saved_queries (
    id              TEXT    NOT NULL PRIMARY KEY,
    profile_id      TEXT    NOT NULL,
    name            TEXT    NOT NULL,
    schema_name     TEXT,
    table_name      TEXT    NOT NULL,
    source_alias    TEXT    NOT NULL,
    projection_mode TEXT    NOT NULL,
    limit_value     INTEGER,
    offset_value    INTEGER NOT NULL DEFAULT 0,
    filter_json     TEXT,
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    UNIQUE (profile_id, name)
);
CREATE TABLE qry_saved_query_columns (
    saved_query_id TEXT    NOT NULL,
    position       INTEGER NOT NULL,
    source_alias   TEXT    NOT NULL,
    column_name    TEXT    NOT NULL,
    alias          TEXT,
    PRIMARY KEY (saved_query_id, position),
    FOREIGN KEY (saved_query_id) REFERENCES qry_saved_queries(id) ON DELETE CASCADE
);
CREATE TABLE qry_saved_query_sorts (
    saved_query_id TEXT    NOT NULL,
    position       INTEGER NOT NULL,
    source_alias   TEXT    NOT NULL,
    column_name    TEXT    NOT NULL,
    direction      TEXT    NOT NULL,
    PRIMARY KEY (saved_query_id, position),
    FOREIGN KEY (saved_query_id) REFERENCES qry_saved_queries(id) ON DELETE CASCADE
);
CREATE TABLE qry_saved_query_joins (
    saved_query_id TEXT    NOT NULL,
    position       INTEGER NOT NULL,
    join_kind      TEXT    NOT NULL,
    from_alias     TEXT    NOT NULL,
    to_schema      TEXT,
    to_table       TEXT    NOT NULL,
    to_alias       TEXT    NOT NULL,
    on_mode        TEXT    NOT NULL,
    from_column    TEXT,
    to_column      TEXT,
    raw_expression TEXT,
    PRIMARY KEY (saved_query_id, position),
    FOREIGN KEY (saved_query_id) REFERENCES qry_saved_queries(id) ON DELETE CASCADE
);
CREATE TABLE app_pending_executions (
                id             TEXT    PRIMARY KEY,
                tool_id        TEXT    NOT NULL,
                connection_id  TEXT    NOT NULL,
                actor_id       TEXT    NOT NULL,
                classification TEXT    NOT NULL,
                payload_json   TEXT    NOT NULL,
                status         TEXT    NOT NULL DEFAULT 'pending',
                created_at     INTEGER NOT NULL,
                expires_at     INTEGER
            , rejection_reason TEXT);
CREATE TABLE sch_schema_snapshots (
    id           TEXT    NOT NULL PRIMARY KEY,
    profile_id   TEXT    NOT NULL,
    database     TEXT,
    captured_at  INTEGER NOT NULL,
    fingerprint  TEXT    NOT NULL,
    depth        TEXT    NOT NULL
);
CREATE TABLE sch_snapshot_tables (
    snapshot_id  TEXT NOT NULL,
    schema_name  TEXT,
    name         TEXT NOT NULL,
    detail_json  TEXT NOT NULL, creation_metadata_json TEXT,
    FOREIGN KEY (snapshot_id) REFERENCES sch_schema_snapshots(id) ON DELETE CASCADE
);
CREATE TABLE cfg_update_settings (
                id                           INTEGER PRIMARY KEY CHECK (id = 1),
                check_for_updates_on_startup INTEGER NOT NULL DEFAULT 1,
                show_whats_new_after_update  INTEGER NOT NULL DEFAULT 1,
                last_run_version             TEXT,
                skipped_update_version       TEXT,
                welcome_shown                INTEGER NOT NULL DEFAULT 0,
                updated_at                   TEXT    NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE cfg_tool_policy_approval_classes (
                id TEXT PRIMARY KEY,
                tool_policy_id TEXT NOT NULL,
                class_name TEXT NOT NULL,
                FOREIGN KEY (tool_policy_id) REFERENCES cfg_tool_policies(id) ON DELETE CASCADE,
                UNIQUE(tool_policy_id, class_name)
            );
CREATE TABLE cfg_keybinding_overrides (
                context      TEXT NOT NULL,
                command_id   TEXT NOT NULL,
                default_keys TEXT NOT NULL,
                keys         TEXT,
                predicate    TEXT,
                updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
                PRIMARY KEY (context, command_id, default_keys)
            );
CREATE TABLE qry_saved_document_queries (
    id              TEXT    NOT NULL PRIMARY KEY,
    profile_id      TEXT    NOT NULL,
    database_name   TEXT    NOT NULL,
    collection_name TEXT    NOT NULL,
    name            TEXT    NOT NULL,
    mode            TEXT    NOT NULL,
    format_version  INTEGER NOT NULL,
    spec_json       TEXT    NOT NULL,
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    UNIQUE (profile_id, database_name, collection_name, name)
);
CREATE TABLE cfg_script_roots (
                id         TEXT PRIMARY KEY,
                path       TEXT NOT NULL UNIQUE,
                label      TEXT NOT NULL,
                position   INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE cfg_telemetry (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                revision INTEGER NOT NULL CHECK (revision >= 1),
                state_json TEXT NOT NULL
            );
CREATE TABLE snp_snippets (
    id          TEXT    NOT NULL PRIMARY KEY,
    name        TEXT    NOT NULL,
    prefix      TEXT    NOT NULL,
    language    TEXT    NOT NULL,
    body        TEXT    NOT NULL,
    builtin_key TEXT,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    UNIQUE (language, prefix)
);
CREATE TABLE cfg_environments (
                id         TEXT PRIMARY KEY,
                name       TEXT,
                tone       TEXT NOT NULL,
                rule       TEXT NOT NULL DEFAULT 'none',
                built_in   INTEGER NOT NULL DEFAULT 0,
                position   INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE cfg_linked_machines (
                id                 TEXT PRIMARY KEY,
                display_name       TEXT NOT NULL,
                host               TEXT NOT NULL,
                port               INTEGER NOT NULL DEFAULT 22,
                user               TEXT NOT NULL,
                identity_file      TEXT,
                remote_socket_path TEXT NOT NULL,
                pinned_fingerprint TEXT,
                enrollment         TEXT NOT NULL DEFAULT 'unenrolled',
                position           INTEGER NOT NULL,
                created_at         TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE TABLE cfg_server_identity (
                id         INTEGER PRIMARY KEY CHECK (id = 1),
                server_id  TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
CREATE INDEX idx_cfg_trusted_clients_governance
    ON cfg_trusted_clients(governance_id);
CREATE INDEX idx_cfg_policy_roles_governance
    ON cfg_policy_roles(governance_id);
CREATE INDEX idx_cfg_tool_policies_governance
    ON cfg_tool_policies(governance_id);
CREATE INDEX idx_cfg_tool_policy_allowed_tools_policy
    ON cfg_tool_policy_allowed_tools(tool_policy_id);
CREATE INDEX idx_cfg_tool_policy_allowed_classes_policy
    ON cfg_tool_policy_allowed_classes(tool_policy_id);
CREATE UNIQUE INDEX idx_cfg_driver_setting_values_driver_key
    ON cfg_driver_setting_values(driver_key, setting_key);
CREATE INDEX idx_cfg_auth_profile_fields_profile
    ON cfg_auth_profile_fields(auth_profile_id);
CREATE UNIQUE INDEX idx_cfg_auth_profile_fields_profile_key
    ON cfg_auth_profile_fields(auth_profile_id, field_key);
CREATE INDEX idx_cfg_proxy_auth_profile
    ON cfg_proxy_auth(proxy_profile_id);
CREATE INDEX idx_cfg_ssh_tunnel_auth_profile
    ON cfg_ssh_tunnel_auth(ssh_tunnel_profile_id);
CREATE INDEX idx_cfg_connection_profile_configs_profile
    ON cfg_connection_profile_configs(profile_id);
CREATE UNIQUE INDEX idx_cfg_connection_profile_configs_profile_key
    ON cfg_connection_profile_configs(profile_id, config_key);
CREATE INDEX idx_cfg_connection_profile_settings_profile
    ON cfg_connection_profile_settings(profile_id);
CREATE UNIQUE INDEX idx_cfg_connection_profile_settings_profile_key
    ON cfg_connection_profile_settings(profile_id, setting_key);
CREATE INDEX idx_cfg_connection_profile_value_refs_profile
    ON cfg_connection_profile_value_refs(profile_id);
CREATE UNIQUE INDEX idx_cfg_connection_profile_value_refs_profile_key
    ON cfg_connection_profile_value_refs(profile_id, ref_key);
CREATE INDEX idx_cfg_connection_driver_configs_profile
    ON cfg_connection_driver_configs(profile_id);
CREATE INDEX idx_cfg_connection_profile_hooks_profile
    ON cfg_connection_profile_hooks(profile_id);
CREATE INDEX idx_cfg_connection_profile_hook_args_hook
    ON cfg_connection_profile_hook_args(hook_id);
CREATE INDEX idx_cfg_connection_profile_hook_envs_hook
    ON cfg_connection_profile_hook_envs(hook_id);
CREATE UNIQUE INDEX idx_cfg_connection_profile_hook_envs_hook_key
    ON cfg_connection_profile_hook_envs(hook_id, key);
CREATE INDEX idx_cfg_connection_profile_governance_profile
    ON cfg_connection_profile_governance(profile_id);
CREATE UNIQUE INDEX idx_cfg_connection_profile_governance_profile_key
    ON cfg_connection_profile_governance(profile_id, governance_key);
CREATE INDEX idx_cfg_connection_profile_governance_bindings_profile
    ON cfg_connection_profile_governance_bindings(profile_id);
CREATE INDEX idx_cfg_connection_profile_gov_binding_roles_binding
    ON cfg_connection_profile_gov_binding_roles(binding_id);
CREATE INDEX idx_cfg_connection_profile_gov_binding_policies_binding
    ON cfg_connection_profile_gov_binding_policies(binding_id);
CREATE INDEX idx_cfg_connection_profile_access_params_profile
    ON cfg_connection_profile_access_params(profile_id);
CREATE INDEX idx_cfg_hook_commands_hook
    ON cfg_hook_commands(hook_id);
CREATE INDEX idx_cfg_hook_environment_hook
    ON cfg_hook_environment(hook_id);
CREATE UNIQUE INDEX idx_cfg_hook_environment_hook_key
    ON cfg_hook_environment(hook_id, key);
CREATE INDEX idx_cfg_hook_bindings_profile
    ON cfg_hook_bindings(profile_id);
CREATE INDEX idx_cfg_hook_bindings_hook
    ON cfg_hook_bindings(hook_id);
CREATE INDEX idx_cfg_service_args_service
    ON cfg_service_args(service_id);
CREATE UNIQUE INDEX idx_cfg_service_args_service_position
    ON cfg_service_args(service_id, position);
CREATE INDEX idx_cfg_service_env_service
    ON cfg_service_env(service_id);
CREATE UNIQUE INDEX idx_cfg_service_env_service_key
    ON cfg_service_env(service_id, key);
CREATE INDEX idx_cfg_connection_folders_parent
    ON cfg_connection_folders(parent_id);
CREATE INDEX idx_cfg_connection_folder_items_folder
    ON cfg_connection_folder_items(folder_id);
CREATE INDEX idx_cfg_connection_folder_items_profile
    ON cfg_connection_folder_items(profile_id);
CREATE INDEX idx_st_recent_items_profile
    ON st_recent_items(profile_id);
CREATE INDEX idx_st_recent_items_accessed
    ON st_recent_items(accessed_at DESC);
CREATE INDEX idx_st_query_history_profile
    ON st_query_history(connection_profile_id);
CREATE INDEX idx_st_query_history_executed
    ON st_query_history(executed_at DESC);
CREATE INDEX idx_st_query_history_favorite
    ON st_query_history(is_favorite);
CREATE INDEX idx_st_saved_query_folders_parent
    ON st_saved_query_folders(parent_id);
CREATE INDEX idx_st_saved_queries_folder
    ON st_saved_queries(folder_id);
CREATE INDEX idx_st_saved_queries_connection
    ON st_saved_queries(connection_id);
CREATE UNIQUE INDEX idx_st_sessions_kind_active
    ON st_sessions(kind) WHERE is_last_active = 1;
CREATE INDEX idx_st_sessions_kind
    ON st_sessions(kind);
CREATE INDEX idx_st_session_tabs_session
    ON st_session_tabs(session_id);
CREATE INDEX idx_st_session_tabs_exec_ctx_connection
    ON st_session_tabs(exec_ctx_connection_id);
CREATE INDEX idx_st_schema_cache_key
    ON st_schema_cache(cache_key);
CREATE INDEX idx_st_schema_cache_fingerprint
    ON st_schema_cache(connection_fingerprint);
CREATE INDEX idx_st_schema_cache_expires
    ON st_schema_cache(expires_at);
CREATE INDEX idx_st_event_log_kind
    ON st_event_log(event_kind);
CREATE INDEX idx_st_event_log_created
    ON st_event_log(created_at DESC);
CREATE INDEX idx_st_event_log_actor_created
    ON st_event_log(actor_id, created_at DESC);
CREATE INDEX idx_st_event_log_tool_created
    ON st_event_log(tool_id, created_at DESC);
CREATE INDEX idx_aud_audit_events_actor
             ON aud_audit_events(actor_id, created_at DESC);
CREATE INDEX idx_aud_audit_events_tool
             ON aud_audit_events(tool_id, created_at DESC);
CREATE INDEX idx_aud_audit_events_profile
             ON aud_audit_events(profile_id);
CREATE INDEX idx_aud_audit_events_decision
             ON aud_audit_events(decision);
CREATE INDEX idx_aud_audit_events_created
             ON aud_audit_events(created_at DESC);
CREATE INDEX idx_aud_audit_events_created_epoch
             ON aud_audit_events(created_at_epoch_ms DESC);
CREATE UNIQUE INDEX idx_aud_audit_events_chain_seq
             ON aud_audit_events(chain_seq) WHERE chain_seq IS NOT NULL;
CREATE INDEX idx_aud_audit_event_entities_event
    ON aud_audit_event_entities(audit_event_id);
CREATE INDEX idx_aud_audit_event_entities_type
    ON aud_audit_event_entities(entity_type);
CREATE INDEX idx_aud_audit_event_attributes_event
    ON aud_audit_event_attributes(audit_event_id);
CREATE UNIQUE INDEX idx_aud_audit_event_attributes_event_key
    ON aud_audit_event_attributes(audit_event_id, attr_key);
CREATE INDEX idx_aud_audit_events_ts_ms ON aud_audit_events(created_at_epoch_ms DESC);
CREATE INDEX idx_aud_audit_events_level ON aud_audit_events(level);
CREATE INDEX idx_aud_audit_events_category ON aud_audit_events(category);
CREATE INDEX idx_aud_audit_events_outcome ON aud_audit_events(outcome);
CREATE INDEX idx_aud_audit_events_source_id ON aud_audit_events(source_id);
CREATE INDEX idx_aud_audit_events_actor_type ON aud_audit_events(actor_type);
CREATE INDEX idx_aud_audit_events_connection_id ON aud_audit_events(connection_id);
CREATE INDEX idx_aud_audit_events_driver_id ON aud_audit_events(driver_id);
CREATE INDEX idx_aud_audit_events_ts_category_level ON aud_audit_events(created_at_epoch_ms DESC, category, level);
CREATE INDEX idx_aud_saved_filters_name ON aud_saved_filters(name);
CREATE INDEX idx_viz_dashboards_profile
    ON viz_dashboards (profile_id);
CREATE INDEX idx_viz_metric_series_chart
    ON viz_saved_chart_source_metric_series (chart_id);
CREATE INDEX idx_viz_metric_dimensions_series
    ON viz_saved_chart_source_metric_dimensions (chart_id, series_index);
CREATE INDEX idx_viz_saved_charts_profile
    ON viz_saved_charts (profile_id);
CREATE INDEX idx_viz_saved_charts_updated_at
    ON viz_saved_charts (updated_at DESC);
CREATE INDEX idx_viz_dashboard_panels_saved_chart
    ON viz_dashboard_panels (saved_chart_id);
CREATE INDEX idx_qry_saved_queries_profile ON qry_saved_queries (profile_id);
CREATE INDEX idx_app_pending_executions_status
                ON app_pending_executions (status);
CREATE INDEX idx_sch_schema_snapshots_profile_db
    ON sch_schema_snapshots (profile_id, database, captured_at DESC);
CREATE INDEX idx_sch_snapshot_tables_snapshot
    ON sch_snapshot_tables (snapshot_id);
CREATE INDEX idx_cfg_tool_policy_approval_classes_policy
                ON cfg_tool_policy_approval_classes(tool_policy_id);
CREATE INDEX idx_qry_saved_document_queries_scope
    ON qry_saved_document_queries (profile_id, database_name, collection_name);
CREATE INDEX idx_snp_snippets_language
    ON snp_snippets (language);
INSERT INTO sys_migrations (name) VALUES ('001_initial');
INSERT INTO sys_migrations (name) VALUES ('002_audit_extended');
INSERT INTO sys_migrations (name) VALUES ('003_audit_settings');
INSERT INTO sys_migrations (name) VALUES ('004_audit_saved_filters');
INSERT INTO sys_migrations (name) VALUES ('005_rpc_service_kind');
INSERT INTO sys_migrations (name) VALUES ('006_rpc_service_api_contract');
INSERT INTO sys_migrations (name) VALUES ('007_session_exec_ctx_json');
INSERT INTO sys_migrations (name) VALUES ('008_general_settings_style');
INSERT INTO sys_migrations (name) VALUES ('009_mssql_instance');
INSERT INTO sys_migrations (name) VALUES ('010_aws_reflect_migration_flag');
INSERT INTO sys_migrations (name) VALUES ('010_viz_charts_and_dashboards');
INSERT INTO sys_migrations (name) VALUES ('011_connection_drop_auth_profile_fk');
INSERT INTO sys_migrations (name) VALUES ('011_viz_saved_chart_metric_source');
INSERT INTO sys_migrations (name) VALUES ('012_viz_saved_chart_metric_series');
INSERT INTO sys_migrations (name) VALUES ('013_viz_dashboard_panel_kind');
INSERT INTO sys_migrations (name) VALUES ('014_audit_settings_log_capture_min_level');
INSERT INTO sys_migrations (name) VALUES ('014_viz_inspector_and_instance_metric');
INSERT INTO sys_migrations (name) VALUES ('015_viz_inspector_saved_chart_id_constraint');
INSERT INTO sys_migrations (name) VALUES ('016_viz_divider_saved_chart_id_constraint');
INSERT INTO sys_migrations (name) VALUES ('017_qry_saved_queries');
INSERT INTO sys_migrations (name) VALUES ('018_app_pending_executions');
INSERT INTO sys_migrations (name) VALUES ('019_hook_env_denylist');
INSERT INTO sys_migrations (name) VALUES ('020_sch_schema_snapshots');
INSERT INTO sys_migrations (name) VALUES ('021_general_settings_schema_snapshot_retention');
INSERT INTO sys_migrations (name) VALUES ('022_hook_kind_json');
INSERT INTO sys_migrations (name) VALUES ('023_profile_hook_interpreter');
INSERT INTO sys_migrations (name) VALUES ('024_s3_config_columns');
INSERT INTO sys_migrations (name) VALUES ('025_general_settings_object_preview_limit');
INSERT INTO sys_migrations (name) VALUES ('026_general_settings_language');
INSERT INTO sys_migrations (name) VALUES ('027_general_settings_key_value_size_limit');
INSERT INTO sys_migrations (name) VALUES ('028_redis_topology_columns');
INSERT INTO sys_migrations (name) VALUES ('029_sch_snapshot_creation_metadata');
INSERT INTO sys_migrations (name) VALUES ('030_general_settings_vim_mode');
INSERT INTO sys_migrations (name) VALUES ('031_general_settings_editor_row_limit');
INSERT INTO sys_migrations (name) VALUES ('032_cfg_update_settings');
INSERT INTO sys_migrations (name) VALUES ('033_connection_profile_environment');
INSERT INTO sys_migrations (name) VALUES ('034_cfg_tool_policy_approval_classes');
INSERT INTO sys_migrations (name) VALUES ('035_cfg_keybinding_overrides');
INSERT INTO sys_migrations (name) VALUES ('036_app_pending_execution_rejection_reason');
INSERT INTO sys_migrations (name) VALUES ('037_qry_saved_document_queries');
INSERT INTO sys_migrations (name) VALUES ('038_general_settings_vim_leader');
INSERT INTO sys_migrations (name) VALUES ('039_cfg_script_roots');
INSERT INTO sys_migrations (name) VALUES ('040_general_settings_fonts');
INSERT INTO sys_migrations (name) VALUES ('041_general_settings_toast_timeout');
INSERT INTO sys_migrations (name) VALUES ('042_connection_profile_navigator_view');
INSERT INTO sys_migrations (name) VALUES ('043_connection_profile_show_all_databases');
INSERT INTO sys_migrations (name) VALUES ('044_ssh_tunnel_config_host');
INSERT INTO sys_migrations (name) VALUES ('045_general_settings_table_alias');
INSERT INTO sys_migrations (name) VALUES ('046_connection_profile_read_only');
INSERT INTO sys_migrations (name) VALUES ('047_general_settings_grid_fk_labels');
INSERT INTO sys_migrations (name) VALUES ('048_general_settings_scrollbar_visibility');
INSERT INTO sys_migrations (name) VALUES ('049_general_settings_inspector_width');
INSERT INTO sys_migrations (name) VALUES ('050_cfg_telemetry');
INSERT INTO sys_migrations (name) VALUES ('051_general_settings_accent_color');
INSERT INTO sys_migrations (name) VALUES ('052_general_settings_mcp_approval_notifications');
INSERT INTO sys_migrations (name) VALUES ('053_snp_snippets');
INSERT INTO sys_migrations (name) VALUES ('054_general_settings_reduce_motion');
INSERT INTO sys_migrations (name) VALUES ('055_general_settings_key_hints');
INSERT INTO sys_migrations (name) VALUES ('056_cfg_environments');
INSERT INTO sys_migrations (name) VALUES ('057_aud_audit_hash_chain');
INSERT INTO sys_migrations (name) VALUES ('058_cfg_linked_machines');
INSERT INTO sys_migrations (name) VALUES ('059_cfg_server_identity');
INSERT INTO sys_migrations (name) VALUES ('060_cfg_proxy_ca_certificate');
INSERT INTO cfg_governance_settings (id, mcp_enabled_by_default) VALUES (1, 0);
