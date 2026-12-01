import FeatureIcon from "@/components/portal/feature-icon";
import styles from "./learning-launchpad.module.css";

export default function LearningLaunchpad({ role }: { role: string }) {
  if (!["teacher", "student", "administrator"].includes(role)) return null;
  const student = role === "student";
  const cards = [
    { href: "/portal/classwork", icon: "forms", title: "Classwork",
      description: student ? "Submit work and read feedback." : "Post assignments and review submissions." },
    { href: student ? "/portal/resources" : "/portal/ilaw", icon: "book",
      title: student ? "Learning resources" : "ILAW lesson plans",
      description: student ? "Find modules and activity sheets." : "Create and export lesson plans." },
    { href: "/portal/aral", icon: "users", title: "ARAL support",
      description: student ? "See activities from your tutor." : role === "administrator" ? "Assign tutors and track progress." : "Record sessions and learner progress." },
  ];
  return (
    <section className={styles.launchpad} aria-label="Teaching and learning tools">
      {cards.map(card => (
        <a key={card.href} href={card.href} className={styles.card}>
          <FeatureIcon name={card.icon} size={22} />
          <div><h3>{card.title}</h3><p>{card.description}</p></div>
        </a>
      ))}
    </section>
  );
}
