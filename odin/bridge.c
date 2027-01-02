// Node-API only. Each worker owns the three typed arrays for this call.
// Keep the buffers alive, verify their sizes, and never retain pointers.
#define NAPI_VERSION 8
#include <node_api.h>
#include <stdint.h>

extern const char *layout_json(void);
extern uint32_t layout_size(void);
extern uint32_t workspace_size(void);
extern uint32_t entrant_size(void);
extern uint32_t score_pair(void *, const void *, const void *, uint32_t, uint32_t);

static void *doubles(napi_env env, napi_value value, size_t bytes) {
    napi_typedarray_type type;
    size_t count;
    void *ptr = NULL;
    if (napi_get_typedarray_info(env, value, &type, &count, &ptr, NULL, NULL) != napi_ok ||
        type != napi_float64_array || count != bytes / sizeof(double) ||
        (uintptr_t)ptr % _Alignof(double) != 0)
        return NULL;
    return ptr;
}

static napi_value score(napi_env env, napi_callback_info info) {
    size_t argc = 5;
    napi_value args[5], result;
    uint32_t trial, seconds;
    if (napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok || argc != 5)
        goto invalid;
    void *work = doubles(env, args[0], workspace_size());
    const void *left = doubles(env, args[1], entrant_size());
    const void *right = doubles(env, args[2], entrant_size());
    if (!work || !left || !right ||
        napi_get_value_uint32(env, args[3], &trial) != napi_ok ||
        napi_get_value_uint32(env, args[4], &seconds) != napi_ok)
        goto invalid;
    if (napi_get_boolean(env, score_pair(work, left, right, trial, seconds) != 0, &result) == napi_ok)
        return result;
invalid:
    napi_throw_type_error(env, NULL, "Invalid duel buffers or parameters.");
    return NULL;
}

NAPI_MODULE_INIT() {
    napi_value layout, bytes, fn;
    if (napi_create_string_utf8(env, layout_json(), layout_size(), &layout) != napi_ok ||
        napi_set_named_property(env, exports, "layout", layout) != napi_ok ||
        napi_create_uint32(env, workspace_size(), &bytes) != napi_ok ||
        napi_set_named_property(env, exports, "workspaceBytes", bytes) != napi_ok ||
        napi_create_function(env, "score", NAPI_AUTO_LENGTH, score, NULL, &fn) != napi_ok ||
        napi_set_named_property(env, exports, "score", fn) != napi_ok) {
        napi_throw_error(env, NULL, "Could not initialize Odin duels.");
        return NULL;
    }
    return exports;
}
