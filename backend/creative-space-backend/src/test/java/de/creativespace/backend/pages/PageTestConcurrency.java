package de.creativespace.backend.pages;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertTrue;

/** Two-session races for the page tests. */
final class PageTestConcurrency {

    private PageTestConcurrency() {}

    /** Releases both tasks at the same instant so their transactions genuinely overlap. */
    static <T> List<T> runConcurrently(Callable<T> first, Callable<T> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<T> a = executor.submit(() -> {
                ready.countDown();
                go.await();
                return first.call();
            });
            Future<T> b = executor.submit(() -> {
                ready.countDown();
                go.await();
                return second.call();
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS), "both tasks must reach the starting line");
            go.countDown();
            return List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
        }
    }
}
