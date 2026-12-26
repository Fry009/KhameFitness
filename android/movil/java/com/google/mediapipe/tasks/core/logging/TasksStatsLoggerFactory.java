package com.google.mediapipe.tasks.core.logging;

import android.content.Context;

/** Sustituye a la de MediaPipe, que manda estadísticas de uso a Google: aquí no sale nada del móvil. */
public final class TasksStatsLoggerFactory {
    private TasksStatsLoggerFactory() { }

    public static TasksStatsLogger create(Context context, String task, String mode) {
        return TasksStatsDummyLogger.create(context, task, mode);
    }
}
