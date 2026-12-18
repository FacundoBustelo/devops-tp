<?php

use Illuminate\Support\Facades\Route;

require '/tmp/observability-routes.php';

// Mounted only by the disposable test override; never copied into runtime images.
if (! app()->environment('testing')) {
    return;
}

Route::post('/api/test/json-logs/ok', fn () => response()->json(['ok' => true]))->name('test.json-logs.ok');
Route::post('/api/test/json-logs/failure', fn () => throw new RuntimeException('SQL password=forbidden-json-exception-secret'))->name('test.json-logs.failure');
