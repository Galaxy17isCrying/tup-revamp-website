import { useEffect, useState } from "react";
import { recordVisit } from "./visit";
import CollegePage, { Building } from "./components/Colleges";
import HomePage from "./components/HomePage";
import StudentAccessPage from "./components/StudentAccessPage";
import PortalPage from "./components/PortalPage";
import StaffAccessPage from "./components/StaffAccessPage";
import StaffPage from "./components/StaffPage";
import NewsArticlePage from "./components/NewsArticlePage";
import ApplicantAccessPage from "./components/ApplicantAccessPage";
import ApplicantPortalPage from "./components/ApplicantPortalPage";
import FacultyEvaluationPage from "./components/FacultyEvaluationPage";
import LibraryAccessPage from "./components/LibraryAccessPage";
import LibraryStaffPage from "./components/LibraryStaffPage";
import LibraryCatalogPage from "./components/LibraryCatalogPage";
import LibraryBookDetailsPage from "./components/LibraryBookDetailsPage";

export default function App() {
  const [content, setContent] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(recordVisit, []);

  useEffect(() => {
    const preventContextMenu = (event) => event.preventDefault();
    document.addEventListener("contextmenu", preventContextMenu, true);
    return () => document.removeEventListener("contextmenu", preventContextMenu, true);
  }, []);

  // Swap any image that fails to load for the crest, on every page.
  useEffect(() => {
    const fallback = ({ target }) => {
      if (target.tagName !== "IMG" || target.dataset.fallback) return;
      target.dataset.fallback = "1";
      console.warn("Image failed to load:", target.src);
      target.src = "/images/crest-3d.png";
    };
    document.addEventListener("error", fallback, true);
    return () => document.removeEventListener("error", fallback, true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadingStartedAt = Date.now();

    fetch("/api/content")
      .then((response) => {
        if (!response.ok) throw new Error(`Content request failed (${response.status})`);
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setContent(data);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason.message);
      })
      .finally(() => {
        const onCollege = window.location.pathname === "/college.html";
        const minimum = onCollege || sessionStorage.getItem("introSeen") ? 0 : 5500;
        sessionStorage.setItem("introSeen", "1");
        const remainingTime = Math.max(0, minimum - (Date.now() - loadingStartedAt));
        window.setTimeout(() => {
          if (!cancelled) setIsLoading(false);
        }, remainingTime);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading) {
    return (
      <main className="site-loading" role="status" aria-label="Loading Coding University">
        <div className="site-skyline" aria-hidden="true">{["gable", "dome", "sawtooth", "tower", "arches", "columns"].map((s) => <Building key={s} style={s} />)}</div>
        <div className="site-loading-content">
          <div className="site-loading-emblem">
            <img src="/images/crest-3d.png" alt="" />
          </div>
          <p className="site-loading-kicker">Welcome to</p>
          <h1>Coding University</h1>
          <p className="site-loading-campus">Manila</p>
          <div className="site-loading-progress" aria-hidden="true"><span /></div>
          <p className="site-loading-message">Preparing your campus experience</p>
        </div>
      </main>
    );
  }

  if (error) {
    return <main className="wrap"><h1>Server is down</h1><p role="alert">{error}</p></main>;
  }

  const page = window.location.pathname.replace(/\/+$/, "");
  const newsArticle = content.news.find((item) => item.url === page && item.body?.length);
  if (newsArticle) {
    document.title = `${newsArticle.title} - Coding University`;
    return <NewsArticlePage content={content} item={newsArticle} />;
  }
  if (page === "/college.html") return <CollegePage content={content} />;
  if (page === "/portal.html") return <PortalPage />;
  if (page === "/staff-access.html") return <StaffAccessPage />;
  if (page === "/staff.html") return <StaffPage />;
  if (page === "/applicant.html") return <ApplicantPortalPage />;
  if (page === "/faculty-evaluation.html") return <FacultyEvaluationPage />;
  if (page === "/library-access.html") return <LibraryAccessPage />;
  if (page === "/library-staff.html") return <LibraryStaffPage />;
  if (page === "/library.html") return <LibraryCatalogPage content={content} />;
  if (page === "/library-book.html") return <LibraryBookDetailsPage content={content} />;
  if (page === "/applicant-access.html") return <ApplicantAccessPage />;
  const studentAccess = page === "/student-access.html";
  document.title = studentAccess ? "Students access - Coding University" : "Coding University - Manila";

  return studentAccess ? (
    <StudentAccessPage />
  ) : (
    <HomePage content={content} />
  );
}
